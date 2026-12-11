import { liveQuery } from 'dexie';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Elm327Ble, friendlyBleError, initElm, parseSupported, type ObdTransport } from '../lib/obd/elm327';
import { DemoTransport } from '../lib/obd/simulator';
import { EXTRA_PIDS, MAKER_PIDS, PIDS, PID_BY_KEY, SUPPORT_BASES, decodeMaker, decodePid, type MakerPidDef, decodeMonitorStatus, decodeVin, kmhToMph, type MonitorStatus, type PidDef, type PidKey } from '../lib/obd/pids';
import { engineLiters, fuelPlan, gallonsPerHour, mpgNow, type FuelPlan } from '../lib/obd/fuel';
import { parseDtcResponse } from '../lib/obd/dtc';
import { readFreezeFrame, type FreezeFrame } from '../lib/obd/freeze';
import { readMisfires, type CylinderMisfire } from '../lib/obd/mode06';
import { AlertWatcher, DEFAULT_ALERTS, beep, crossedLimits, type ActiveAlert, type AlertSettings } from '../lib/obd/alerts';
import { logPoint, recordingFromLog, type RawLog } from '../lib/obd/record';
import { readOdometer } from '../lib/obd/odometer';
import { modulesFor, readModuleCodes, type ModuleScan } from '../lib/obd/modules';
import { bumpOdometer, db, setOdometerFromCar, today } from '../db';

export type ConnStatus = 'idle' | 'connecting' | 'connected' | 'error';
/** Latest reading per sensor key (see PID_BY_KEY), in the car's own units. */
export type Live = Partial<Record<PidKey, number | null>> & Record<string, number | null | undefined>;

export interface TripState {
  startedAt: number;
  miles: number;
  gallons: number;
  maxRpm: number;
  startOdometer: number;
}

/** The car's mileage on this drive: read from the car on connect, or the app's own count plus distance driven. */
export interface OdometerInfo {
  /** Mileage when the drive started. */
  start: number;
  source: 'standard' | 'ford' | 'estimate';
}

interface ObdApi {
  status: ConnStatus;
  error?: string;
  deviceName?: string;
  isDemo: boolean;
  vehicleId?: number;
  live: Live;
  instantMpg: number | null;
  /** True when MPG is worked out from other sensors because the car doesn't send air flow or fuel rate. */
  mpgEstimated: boolean;
  /** Whether MPG can be shown for this car at all (null until connected). */
  hasMpg: boolean | null;
  /** Standard sensors this car says it has (two-character PIDs), plus maker sensors that answered. Empty until connected. */
  available: Set<string>;
  trip?: TripState;
  odometer?: OdometerInfo;
  connect: (kind: 'ble' | 'demo', vehicleId: number) => Promise<void>;
  disconnect: () => Promise<void>;
  /** Sensors this car answers, in the order to list them. */
  sensors: PidDef[];
  /** Warnings showing right now (see lib/obd/alerts.ts). */
  alerts: ActiveAlert[];
  /** Whether this drive is getting GPS positions. */
  gps: 'off' | 'on' | 'denied';
  readCodes: (onProgress?: (text: string) => void) => Promise<CodeScanResult>;
  clearCodes: () => Promise<void>;
  readVin: () => Promise<string | null>;
}

export interface CodeScanResult {
  stored: string[];
  pending: string[];
  permanent: string[];
  /** Codes from the car's other computers. Null when this car's module addresses aren't known. */
  modules: ModuleScan | null;
  monitors: MonitorStatus | null;
  freeze: FreezeFrame | null;
  misfires: CylinderMisfire[];
}

const Ctx = createContext<ObdApi | null>(null);

/** Main sensors first, then the rest in the catalog's order. */
const ALL_ORDER: PidDef[] = [
  ...(['speed', 'rpm', 'coolant', 'oilTemp'] as PidKey[]).map((k) => PIDS[k]),
  ...MAKER_PIDS,
  ...(['voltage', 'load', 'throttle', 'maf', 'map', 'intakeTemp', 'fuelLevel'] as PidKey[]).map((k) => PIDS[k]),
  ...EXTRA_PIDS,
];

/** Ask one computer for a maker-specific reading, then point requests back at every computer (7DF). */
async function readMaker(t: ObdTransport, def: MakerPidDef, header: string): Promise<number | null> {
  try {
    await t.send('ATSH' + header);
    return decodeMaker(def, await t.send(def.cmd, 3000));
  } finally {
    await t.send('ATSH7DF').catch(() => undefined);
  }
}

const sameAlerts = (a: ActiveAlert[], b: ActiveAlert[]) => a.length === b.length && a.every((x, i) => x.id === b[i].id && x.title === b[i].title);

// Fast sensors every loop; the main slow ones rotate one per loop, and every other supported sensor rotates one per loop.
const FAST: PidKey[] = ['rpm', 'speed'];
const SLOW: PidKey[] = ['coolant', 'throttle', 'load', 'fuelLevel', 'voltage', 'intakeTemp', 'oilTemp', 'map'];

export function ObdProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ConnStatus>('idle');
  const [error, setError] = useState<string>();
  const [live, setLive] = useState<Live>({});
  const [trip, setTrip] = useState<TripState>();
  const [odometer, setOdometer] = useState<OdometerInfo>();
  const [vehicleId, setVehicleId] = useState<number>();
  const [isDemo, setIsDemo] = useState(false);
  const [deviceName, setDeviceName] = useState<string>();
  const transport = useRef<ObdTransport | null>(null);
  const supported = useRef<Set<string>>(new Set());
  /** Where fuel use comes from on this car (see lib/obd/fuel.ts). */
  const fuel = useRef<FuelPlan | null>(null);
  const [fuelInfo, setFuelInfo] = useState<{ plan: FuelPlan | null } | null>(null);
  const [available, setAvailable] = useState<Set<string>>(new Set());
  /** Maker-specific sensors this car answered on connect, with the computer address that answered. */
  const maker = useRef<{ def: MakerPidDef; header: string }[]>([]);
  const polling = useRef(false);
  const busy = useRef(false); // pause polling during code reads
  const inLoop = useRef(false); // a polling round is mid-way (it may have pointed requests at one computer)
  const tripRef = useRef<TripState | undefined>(undefined);
  const demoRef = useRef(false);
  const vehicleRef = useRef<number | undefined>(undefined);
  /** Whether the car talks CAN (protocols 6–9), which the module scan needs. */
  const canBus = useRef(false);
  const logRef = useRef<RawLog>(new Map());
  const seen = useRef<Set<string>>(new Set());
  const [sensors, setSensors] = useState<PidDef[]>([]);
  const [alerts, setAlerts] = useState<ActiveAlert[]>([]);
  const [gps, setGps] = useState<'off' | 'on' | 'denied'>('off');
  const alertCfg = useRef<AlertSettings>(DEFAULT_ALERTS);
  const audio = useRef<AudioContext | undefined>(undefined);

  // Keep the screen on while connected, so a phone on the dash keeps reading the car.
  useEffect(() => {
    if (status !== 'connected') return;
    type Lock = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Lock> } };
    if (!nav.wakeLock) return;
    let lock: Lock | undefined;
    let done = false;
    const grab = () => {
      if (done || document.visibilityState !== 'visible') return;
      nav.wakeLock!.request('screen').then((l) => {
        if (done) void l.release().catch(() => undefined);
        else lock = l;
      }, () => undefined);
    };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', grab);
      void lock?.release().catch(() => undefined);
    };
  }, [status]);

  // Pick up changes to this car's warning limits, even mid-drive.
  useEffect(() => {
    if (!vehicleId) return;
    const sub = liveQuery(() => db.vehicles.get(vehicleId)).subscribe((v) => {
      alertCfg.current = { ...DEFAULT_ALERTS, ...v?.alerts };
    });
    return () => sub.unsubscribe();
  }, [vehicleId]);

  // Follow the car's position during a real drive, so the drive can be shown as a route.
  useEffect(() => {
    if (status !== 'connected' || isDemo || !('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const t = tripRef.current;
        if (!t || p.coords.accuracy > 100) return;
        const at = (p.timestamp - t.startedAt) / 1000;
        logPoint(logRef.current, 'lat', at, Math.round(p.coords.latitude * 1e6) / 1e6);
        logPoint(logRef.current, 'lon', at, Math.round(p.coords.longitude * 1e6) / 1e6);
        setGps('on');
      },
      (e) => setGps(e.code === e.PERMISSION_DENIED ? 'denied' : 'off'),
      { enableHighAccuracy: true, maximumAge: 2000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      setGps('off');
    };
  }, [status, isDemo]);

  const saveTrip = useCallback(async (vid: number) => {
    const t = tripRef.current;
    const log = logRef.current;
    tripRef.current = undefined;
    logRef.current = new Map();
    setTrip(undefined);
    // Demo drives are not real, so never save them or touch the odometer.
    if (!t || t.miles < 0.1 || demoRef.current) return;
    let built: ReturnType<typeof recordingFromLog>;
    try {
      built = recordingFromLog(log);
    } catch {
      built = undefined; // a bad recording must never lose the drive itself
    }
    const durationSec = Math.round((Date.now() - t.startedAt) / 1000);
    await db.trips.add({
      vehicleId: vid,
      startedAt: new Date(t.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      miles: Math.round(t.miles * 10) / 10,
      avgMpg: t.gallons > 0 ? Math.round((t.miles / t.gallons) * 10) / 10 : undefined,
      maxRpm: Math.round(t.maxRpm),
      durationSec,
      ...(built && {
        avgMph: built.avgMph,
        maxMph: built.maxMph,
        idleSec: built.idleSec,
        maxCoolantF: built.maxCoolantF,
        recording: built.recording,
      }),
    } as never);
    await bumpOdometer(vid, t.startOdometer + t.miles);
  }, []);

  const poll = useCallback(async () => {
    let slowIdx = 0;
    let extraIdx = 0;
    let lastTick = performance.now();
    let runningSince: number | undefined;
    let savedMiles = 0;
    const watcher = new AlertWatcher();
    const sup = (d: PidDef) => supported.current.has(d.pid);
    // Whatever this car's fuel figure comes from is read every loop, so MPG keeps up.
    const fuelKeys = fuel.current?.keys ?? [];
    const fast = [...FAST, ...fuelKeys].map((k) => PID_BY_KEY[k]).filter((d, i, a) => d && sup(d) && a.indexOf(d) === i);
    const slow = SLOW.map((k) => PIDS[k]).filter((d) => sup(d) && !fast.includes(d));
    const extra: PidDef[] = [...EXTRA_PIDS.filter((d) => sup(d) && !fast.includes(d)), ...maker.current.map((m) => m.def)];
    const latest: Live = {};
    while (polling.current && transport.current) {
      if (busy.current) {
        await new Promise((r) => setTimeout(r, 100));
        continue;
      }
      const defs = [...fast];
      if (slow.length) defs.push(slow[slowIdx++ % slow.length]);
      if (extra.length) defs.push(extra[extraIdx++ % extra.length]);
      const values: Live = {};
      const t = tripRef.current;
      inLoop.current = true;
      for (const d of defs) {
        let v: number | null;
        try {
          const m = maker.current.find((x) => x.def === d);
          v = m ? await readMaker(transport.current, m.def, m.header) : decodePid(d, await transport.current.send('01' + d.pid));
        } catch {
          v = null;
        }
        if (!transport.current) break;
        values[d.key] = v;
        if (v != null && Number.isFinite(v)) {
          if (!seen.current.has(d.key)) {
            seen.current.add(d.key);
            setSensors(ALL_ORDER.filter((x) => seen.current.has(x.key)));
          }
          if (t) logPoint(logRef.current, d.key, (Date.now() - t.startedAt) / 1000, Math.round(v * 1000) / 1000);
        }
      }
      inLoop.current = false;
      const now = performance.now();
      const dt = (now - lastTick) / 1000;
      lastTick = now;
      Object.assign(latest, values);
      setLive((prev) => ({ ...prev, ...values }));
      if (t && dt < 10) {
        if (values.speed != null) t.miles += (kmhToMph(values.speed) * dt) / 3600;
        const gph = gallonsPerHour(fuel.current, latest);
        if (gph != null) t.gallons += (gph * dt) / 3600;
        if (values.rpm != null) t.maxRpm = Math.max(t.maxRpm, values.rpm);
        const m = mpgNow(latest.speed, gph);
        if (m != null) logPoint(logRef.current, 'mpg', (Date.now() - t.startedAt) / 1000, Math.round(m * 10) / 10);
        setTrip({ ...t });
        // Keep the car's mileage current every mile, so it's right even if the page is closed without disconnecting.
        if (!demoRef.current && vehicleRef.current && t.miles - savedMiles >= 1) {
          savedMiles = t.miles;
          void bumpOdometer(vehicleRef.current, t.startOdometer + t.miles);
        }
      }
      // Warnings
      const running = (latest.rpm ?? 0) > 500;
      if (running) runningSince ??= now;
      else runningSince = undefined;
      const crossed = crossedLimits(
        { coolant: latest.coolant, oilTemp: latest.oilTemp, transTemp: latest.fordTft, voltage: latest.voltage, rpm: latest.rpm, runningSec: runningSince ? (now - runningSince) / 1000 : 0 },
        alertCfg.current,
      );
      const started = watcher.update(crossed, now);
      if (started.length && alertCfg.current.sound) beep(audio.current);
      setAlerts((prev) => (sameAlerts(prev, watcher.active) ? prev : [...watcher.active]));
      if (!defs.length) await new Promise((r) => setTimeout(r, 500));
    }
  }, []);

  const disconnect = useCallback(async () => {
    polling.current = false;
    const t = transport.current;
    transport.current = null;
    if (t) t.onDisconnect = undefined;
    if (vehicleId) await saveTrip(vehicleId);
    await t?.disconnect().catch(() => undefined);
    setStatus('idle');
    setLive({});
    setAlerts([]);
    setAvailable(new Set());
    setFuelInfo(null);
  }, [saveTrip, vehicleId]);

  const connect = useCallback(
    async (kind: 'ble' | 'demo', vid: number) => {
      setError(undefined);
      setStatus('connecting');
      // Sound must be unlocked from the tap that started connecting (iPhone rule).
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC && !audio.current) audio.current = new AC();
        void audio.current?.resume();
      } catch {
        /* no sound */
      }
      setVehicleId(vid);
      vehicleRef.current = vid;
      setOdometer(undefined);
      setIsDemo(kind === 'demo');
      demoRef.current = kind === 'demo';
      try {
        let t: ObdTransport;
        if (kind === 'demo') t = new DemoTransport();
        else {
          const ble = new Elm327Ble();
          await ble.connect();
          t = ble;
        }
        t.onDisconnect = () => {
          polling.current = false;
          transport.current = null;
          void saveTrip(vid);
          setStatus('idle');
          setError('The adapter disconnected.');
        };
        const proto = await initElm(t);
        canBus.current = /[6-9]$/.test(proto);
        const sup = new Set<string>();
        for (const base of SUPPORT_BASES) {
          const cmd = '01' + base.toString(16).padStart(2, '0').toUpperCase();
          const r = await t.send(cmd).catch(() => '');
          parseSupported(r, base).forEach((p) => sup.add(p));
        }
        // If the car did not report a bitmap, try everything.
        supported.current = sup.size ? sup : new Set(Object.values(PIDS).map((p) => p.pid));
        seen.current = new Set();
        setSensors([]);
        setAlerts([]);
        logRef.current = new Map();
        transport.current = t;
        setDeviceName(t.name);
        const v = await db.vehicles.get(vid);
        alertCfg.current = { ...DEFAULT_ALERTS, ...v?.alerts };
        fuel.current = fuelPlan(supported.current, engineLiters(v?.engine));
        setFuelInfo({ plan: fuel.current });
        // Maker-specific sensors: only on CAN cars (protocols 6–9), only for this make, and only if they answer.
        maker.current = [];
        if (/[6-9]$/.test(proto) && v) {
          for (const def of MAKER_PIDS.filter((d) => d.make.test(v.make))) {
            for (const header of def.headers) {
              if ((await readMaker(t, def, header).catch(() => null)) != null) {
                maker.current.push({ def, header });
                break;
              }
            }
          }
        }
        // The car's own odometer, where it will say. Demo drives show a reading but never save it.
        let start = v?.odometer ?? 0;
        let source: OdometerInfo['source'] = 'estimate';
        if (v) {
          const read = await readOdometer(t, v.make, v.odometer, /[6-9]$/.test(proto));
          if (read) {
            start = read.miles;
            source = read.source;
            if (kind !== 'demo') await setOdometerFromCar(vid, read.miles);
          }
        }
        setOdometer({ start, source });
        setAvailable(new Set([...supported.current, ...maker.current.map((m) => m.def.key)]));
        tripRef.current = { startedAt: Date.now(), miles: 0, gallons: 0, maxRpm: 0, startOdometer: start };
        setTrip({ ...tripRef.current });
        setStatus('connected');
        polling.current = true;
        void poll();
      } catch (e) {
        const msg = friendlyBleError(e);
        setStatus(msg ? 'error' : 'idle');
        if (msg) setError(msg);
        await transport.current?.disconnect().catch(() => undefined);
        transport.current = null;
      }
    },
    [poll, saveTrip],
  );

  const withPause = useCallback(async <T,>(fn: (t: ObdTransport) => Promise<T>): Promise<T> => {
    const t = transport.current;
    if (!t) throw new Error('Not connected');
    busy.current = true;
    // Let the polling round in progress finish, so its requests don't mix with these.
    for (let i = 0; i < 50 && inLoop.current; i++) await new Promise((r) => setTimeout(r, 50));
    try {
      return await fn(t);
    } finally {
      busy.current = false;
    }
  }, []);

  const readCodes = useCallback(
    (onProgress?: (text: string) => void) =>
      withPause(async (t) => {
        onProgress?.('Reading engine codes…');
        const stored = parseDtcResponse(await t.send('03', 8000), '43');
        const pending = parseDtcResponse(await t.send('07', 8000).catch(() => ''), '47');
        // Permanent codes (Mode 0A): only on 2010+ cars; older ones answer NO DATA, which reads as none.
        const permanent = parseDtcResponse(await t.send('0A', 8000).catch(() => ''), '4A');
        const monitors = decodeMonitorStatus(await t.send('0101').catch(() => ''));
        // The snapshot the car saved when a code set. Only worth the time when there is a stored code.
        const freeze = stored.length ? await readFreezeFrame(t, supported.current).catch(() => null) : null;
        // Misfire counts per cylinder, kept by the engine computer even when there's no code.
        const misfires = await readMisfires(t).catch(() => []);
        // The car's other computers (brakes, airbags, body…), one at a time. CAN cars only.
        const v = vehicleId ? await db.vehicles.get(vehicleId) : undefined;
        const list = v && canBus.current ? modulesFor(v.make) : [];
        const modules = list.length
          ? await readModuleCodes(t, list, (i, n, name) => onProgress?.(name ? `Checking ${name.toLowerCase()} (${i + 1} of ${n})…` : 'Finishing…'))
          : null;
        if (vehicleId && !demoRef.current)
          await db.scans.add({ vehicleId, date: today(), stored, pending, permanent, milOn: monitors?.milOn, ...(modules && { moduleScan: modules }), ...(freeze && { freezeFrame: freeze }), ...(misfires.length && { misfires }) } as never);
        return { stored, pending, permanent, modules, monitors, freeze, misfires };
      }),
    [withPause, vehicleId],
  );

  const clearCodes = useCallback(
    () =>
      withPause(async (t) => {
        await t.send('04', 8000);
        if (vehicleId && !demoRef.current)
          await db.scans.add({ vehicleId, date: today(), stored: [], pending: [], cleared: true } as never);
      }),
    [withPause, vehicleId],
  );

  const readVin = useCallback(() => withPause(async (t) => decodeVin(await t.send('0902', 8000))), [withPause]);

  useEffect(() => () => void transport.current?.disconnect(), []);

  const mpg = mpgNow(live.speed, gallonsPerHour(fuelInfo?.plan ?? null, live));

  return (
    <Ctx.Provider
      value={{
        status,
        error,
        deviceName,
        isDemo,
        vehicleId,
        live,
        instantMpg: mpg,
        mpgEstimated: !!fuelInfo?.plan?.estimated,
        hasMpg: fuelInfo ? !!fuelInfo.plan : null,
        available,
        trip,
        odometer,
        sensors,
        alerts,
        gps,
        connect,
        disconnect,
        readCodes,
        clearCodes,
        readVin,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useObd() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useObd outside provider');
  return v;
}
