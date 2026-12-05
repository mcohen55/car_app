import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Elm327Ble, initElm, parseSupported, type ObdTransport } from '../lib/obd/elm327';
import { DemoTransport } from '../lib/obd/simulator';
import { PIDS, decodePid, decodeMonitorStatus, decodeVin, instantMpg, kmhToMph, type MonitorStatus, type PidKey } from '../lib/obd/pids';
import { parseDtcResponse } from '../lib/obd/dtc';
import { bumpOdometer, db, today } from '../db';

export type ConnStatus = 'idle' | 'connecting' | 'connected' | 'error';
export type Live = Partial<Record<PidKey, number | null>>;

export interface TripState {
  startedAt: number;
  miles: number;
  gallons: number;
  maxRpm: number;
  startOdometer: number;
}

interface ObdApi {
  status: ConnStatus;
  error?: string;
  deviceName?: string;
  isDemo: boolean;
  vehicleId?: number;
  live: Live;
  instantMpg: number | null;
  trip?: TripState;
  connect: (kind: 'ble' | 'demo', vehicleId: number) => Promise<void>;
  disconnect: () => Promise<void>;
  readCodes: () => Promise<{ stored: string[]; pending: string[]; monitors: MonitorStatus | null }>;
  clearCodes: () => Promise<void>;
  readVin: () => Promise<string | null>;
}

const Ctx = createContext<ObdApi | null>(null);

// Fast PIDs every loop, slow ones rotate one per loop.
const FAST: PidKey[] = ['rpm', 'speed', 'maf'];
const SLOW: PidKey[] = ['coolant', 'throttle', 'load', 'fuelLevel', 'voltage', 'intakeTemp', 'oilTemp'];
const GRAMS_PER_GALLON_GAS = 2798;

export function ObdProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ConnStatus>('idle');
  const [error, setError] = useState<string>();
  const [live, setLive] = useState<Live>({});
  const [trip, setTrip] = useState<TripState>();
  const [vehicleId, setVehicleId] = useState<number>();
  const [isDemo, setIsDemo] = useState(false);
  const [deviceName, setDeviceName] = useState<string>();
  const transport = useRef<ObdTransport | null>(null);
  const supported = useRef<Set<string>>(new Set());
  const polling = useRef(false);
  const busy = useRef(false); // pause polling during code reads
  const tripRef = useRef<TripState | undefined>(undefined);
  const demoRef = useRef(false);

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

  const saveTrip = useCallback(async (vid: number) => {
    const t = tripRef.current;
    tripRef.current = undefined;
    setTrip(undefined);
    // Demo drives are not real, so never save them or touch the odometer.
    if (!t || t.miles < 0.1 || demoRef.current) return;
    await db.trips.add({
      vehicleId: vid,
      startedAt: new Date(t.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      miles: Math.round(t.miles * 10) / 10,
      avgMpg: t.gallons > 0 ? Math.round((t.miles / t.gallons) * 10) / 10 : undefined,
      maxRpm: Math.round(t.maxRpm),
    } as never);
    await bumpOdometer(vid, t.startOdometer + t.miles);
  }, []);

  const poll = useCallback(async () => {
    let slowIdx = 0;
    let lastTick = performance.now();
    while (polling.current && transport.current) {
      if (busy.current) {
        await new Promise((r) => setTimeout(r, 100));
        continue;
      }
      const keys = [...FAST, SLOW[slowIdx++ % SLOW.length]].filter((k) => supported.current.has(PIDS[k].pid));
      const values: Live = {};
      for (const k of keys) {
        try {
          values[k] = decodePid(PIDS[k], await transport.current.send('01' + PIDS[k].pid));
        } catch {
          values[k] = null;
        }
      }
      const now = performance.now();
      const dt = (now - lastTick) / 1000;
      lastTick = now;
      setLive((prev) => ({ ...prev, ...values }));
      const t = tripRef.current;
      if (t && dt < 10) {
        if (values.speed != null) t.miles += (kmhToMph(values.speed) * dt) / 3600;
        if (values.maf != null) t.gallons += (values.maf * dt) / (14.7 * GRAMS_PER_GALLON_GAS);
        if (values.rpm != null) t.maxRpm = Math.max(t.maxRpm, values.rpm);
        setTrip({ ...t });
      }
      if (!keys.length) await new Promise((r) => setTimeout(r, 500));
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
  }, [saveTrip, vehicleId]);

  const connect = useCallback(
    async (kind: 'ble' | 'demo', vid: number) => {
      setError(undefined);
      setStatus('connecting');
      setVehicleId(vid);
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
        await initElm(t);
        const sup = new Set<string>();
        for (const base of [0x00, 0x20, 0x40]) {
          const cmd = '01' + base.toString(16).padStart(2, '0').toUpperCase();
          const r = await t.send(cmd).catch(() => '');
          parseSupported(r, base).forEach((p) => sup.add(p));
        }
        // If the car did not report a bitmap, try everything.
        supported.current = sup.size ? sup : new Set(Object.values(PIDS).map((p) => p.pid));
        transport.current = t;
        setDeviceName(t.name);
        const v = await db.vehicles.get(vid);
        tripRef.current = { startedAt: Date.now(), miles: 0, gallons: 0, maxRpm: 0, startOdometer: v?.odometer ?? 0 };
        setTrip({ ...tripRef.current });
        setStatus('connected');
        polling.current = true;
        void poll();
      } catch (e) {
        const msg = (e as Error).message || String(e);
        setStatus(/cancel/i.test(msg) ? 'idle' : 'error');
        if (!/cancel/i.test(msg)) setError(msg);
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
    try {
      return await fn(t);
    } finally {
      busy.current = false;
    }
  }, []);

  const readCodes = useCallback(
    () =>
      withPause(async (t) => {
        const stored = parseDtcResponse(await t.send('03', 8000), '43');
        const pending = parseDtcResponse(await t.send('07', 8000).catch(() => ''), '47');
        const monitors = decodeMonitorStatus(await t.send('0101').catch(() => ''));
        if (vehicleId && !demoRef.current)
          await db.scans.add({ vehicleId, date: today(), stored, pending, milOn: monitors?.milOn } as never);
        return { stored, pending, monitors };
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

  const mpg = live.speed != null && live.maf != null ? instantMpg(live.speed, live.maf) : null;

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
        trip,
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
