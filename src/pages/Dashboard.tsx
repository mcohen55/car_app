import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, SlidersHorizontal, Bluetooth, Fingerprint, Info, Laptop, MapPin, PlayCircle, Power, Search, Smartphone } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useObd } from '../state/obd';
import { useVehicles } from '../state/vehicle';
import { bluetoothSupported } from '../lib/obd/elm327';
import { ALL_PIDS, MAKER_PIDS, PIDS, PID_BY_KEY, cToF, kmhToMph } from '../lib/obd/pids';
import { db } from '../db';
import { Empty, Gauge, Modal, fmtMiles } from '../components/ui';
import { DEFAULT_ALERTS, usReading, type AlertSettings } from '../lib/obd/alerts';
import { fmtValue } from '../lib/carscanner';
import { gaugeContext, type GaugeContext, type GaugeRange } from '../lib/obd/context';
import { mpgHistory } from '../lib/drives';
import type { Vehicle } from '../db';

const isIos = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Where a reading sits against its normal range: green zone, red zone, and a marker for now. */
function RangeBar({ range, value }: { range: GaugeRange; value: number }) {
  const pos = (x: number) => Math.max(0, Math.min(100, ((x - range.min) / (range.max - range.min)) * 100));
  return (
    <div className="range">
      <div className="range-track" aria-hidden="true">
        <i className="range-zone" style={{ left: `${pos(range.lo)}%`, width: `${pos(range.hi) - pos(range.lo)}%` }} />
        {range.red != null && <i className="range-zone red" style={{ left: `${pos(range.red)}%`, right: 0 }} />}
        <i className="range-mark" style={{ left: `${Math.max(2, Math.min(98, pos(value)))}%` }} />
      </div>
      <span className="range-cap">{range.caption}</span>
    </div>
  );
}

const pillTone = (c: GaugeContext) => (c.tone === 'plain' ? '' : c.tone);

interface TileInfo {
  key: string;
  label: string;
  value: string;
  unit: string;
  /** The number behind value, in the unit shown. */
  num: number | null;
  est?: boolean;
  ctx?: GaugeContext;
}

/** A small gauge. With context it shows a status word and a range bar, and opens an explanation when tapped. */
function Tile({ t, onOpen }: { t: TileInfo; onOpen: () => void }) {
  const { ctx } = t;
  const body = (
    <>
      <span className="stat-label tile-label">{t.label}{ctx && <Info size={15} aria-hidden="true" />}</span>
      <span className="stat-value" style={{ fontSize: 24, color: ctx?.tone === 'bad' ? 'var(--bad)' : undefined }}>
        {t.value}
        {t.unit && <small>{t.unit}</small>}
        {t.est && t.num != null && <span className="est">est.</span>}
      </span>
      {ctx && t.num != null && (
        <>
          {ctx.word && <span className={`pill ${pillTone(ctx)}`}><span className="dot" />{ctx.word}</span>}
          {ctx.range && <RangeBar range={ctx.range} value={t.num} />}
        </>
      )}
    </>
  );
  return ctx && t.num != null ? (
    <button type="button" className="card stack tile tap" onClick={onOpen} aria-label={`${t.label} ${t.value} ${t.unit}${ctx.word ? `, ${ctx.word}` : ''}. What this means`}>
      {body}
    </button>
  ) : (
    <div className="card stack tile">{body}</div>
  );
}

/** What a gauge reading means, in plain English. */
function GaugeSheet({ t, onClose }: { t: TileInfo; onClose: () => void }) {
  const ctx = t.ctx!;
  return (
    <Modal title={t.label} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="card stack" style={{ gap: 6 }}>
        <div className="row" style={{ gap: 10, alignItems: 'baseline' }}>
          <span className="stat-value">{t.value}<small>{t.unit}</small>{t.est && <span className="est">est.</span>}</span>
          {ctx.word && <span className={`pill ${pillTone(ctx)}`}><span className="dot" />{ctx.word}</span>}
        </div>
        {ctx.range && t.num != null && <RangeBar range={ctx.range} value={t.num} />}
      </div>
      <div className="card stack gauge-explain">
        <div><h3>What it is</h3><p>{ctx.what}</p></div>
        <div><h3>What yours means</h3><p>{ctx.means}</p></div>
        <div><h3>When to worry</h3><p>{ctx.worry}</p></div>
      </div>
    </Modal>
  );
}

const fmt = (v: number | null | undefined, d = 0) => (v == null ? '—' : v.toFixed(d));

function Duration({ since }: { since: number }) {
  const s = Math.floor((Date.now() - since) / 1000);
  return <>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</>;
}

/** Every sensor the car has answered so far, updating live. */
function AllSensors() {
  const { sensors, live } = useObd();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  if (!sensors.length) return null;
  const f = q.trim().toLowerCase();
  const rows = sensors.filter((d) => !f || d.label.toLowerCase().includes(f));
  return (
    <div className="card">
      <div className="card-head">
        <h2>All sensors <span className="small faint" style={{ fontWeight: 400 }}>{sensors.length} on this car</span></h2>
        <button className="btn ghost sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide' : 'Show all'}</button>
      </div>
      {open && (
        <>
          <p className="small dim" style={{ marginTop: -4 }}>The main gauges update several times a second. The rest take turns, so each one refreshes every few seconds. All of them are saved with the drive.</p>
          {sensors.length > 10 && (
            <div style={{ position: 'relative', margin: '8px 0' }}>
              <Search size={16} className="faint" style={{ position: 'absolute', left: 12, top: 12 }} />
              <input className="input" style={{ paddingLeft: 36 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a sensor" />
            </div>
          )}
          <table className="sensor-table num live-sensors">
            <tbody>
              {rows.map((d) => {
                const raw = live[d.key];
                const r = raw == null ? null : usReading(d, raw);
                return (
                  <tr key={d.key}>
                    <td>{d.label}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{r ? fmtValue(r.value, r.unit) : '—'}{r && r.unit && r.unit !== 'count' && <span className="faint"> {r.unit}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

/** The small gauges under the dials, and the names they show. "mpg" is worked out from speed and air flow. */
const DEFAULT_TILES = ['mpg', 'throttle', 'load', 'voltage', 'fuelLevel', 'intakeTemp', 'oilTemp', 'maf'];
const MAX_TILES = 8;
const TILE_NAMES: Record<string, string> = { voltage: 'Battery', intakeTemp: 'Intake air', maf: 'Air flow', throttle: 'Throttle', fordTft: 'Transmission', map: 'Manifold pressure', p07: 'Fuel trim', p09: 'Fuel trim, side 2', p46: 'Outside air', p43: 'Engine load (absolute)' };
/** When the car doesn't send a picked gauge, show the first of these it does send instead. */
const FILL_TILES = ['fordTft', 'p07', 'oilTemp', 'voltage', 'load', 'throttle', 'fuelLevel', 'intakeTemp', 'p46', 'map', 'p09'];

/** Pick up to 8 gauges for this car, from the sensors it has. */
function GaugePicker({ vehicle, current, onClose }: { vehicle: Vehicle; current: string[]; onClose: () => void }) {
  const { sensors, status } = useObd();
  const [picked, setPicked] = useState<string[]>(current);
  // Connected: what this car actually answers. Otherwise: the common ones plus this make's extras.
  const pool = status === 'connected' && sensors.length
    ? sensors
    : [...Object.values(PIDS), ...MAKER_PIDS.filter((d) => d.make.test(vehicle.make)), ...ALL_PIDS.filter((d) => current.includes(d.key) && !(d.key in PIDS) && !MAKER_PIDS.includes(d as never))];
  const options = [{ key: 'mpg', label: 'Instant MPG' }, ...pool.filter((d) => d.key !== 'speed' && d.key !== 'rpm' && d.key !== 'coolant').map((d) => ({ key: d.key, label: TILE_NAMES[d.key] && TILE_NAMES[d.key].toLowerCase() !== d.label.toLowerCase() ? `${TILE_NAMES[d.key]} (${d.label.toLowerCase()})` : d.label }))];
  const toggle = (k: string) => setPicked(picked.includes(k) ? picked.filter((x) => x !== k) : picked.length < MAX_TILES ? [...picked, k] : picked);
  const save = async () => {
    await db.vehicles.update(vehicle.id, { tiles: picked });
    onClose();
  };
  return (
    <Modal title="Choose gauges" onClose={onClose} footer={<><button className="btn ghost" onClick={() => setPicked(DEFAULT_TILES)}>Reset</button><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={!picked.length}>Save</button></>}>
      <p className="small dim" style={{ marginTop: 0 }}>Pick up to {MAX_TILES} for {vehicle.nickname || `${vehicle.year} ${vehicle.model}`}, in the order you want them. Speed, RPM and coolant always show as dials.{status !== 'connected' ? ' Connect to the car to choose from every sensor it has.' : ''}</p>
      <p className="small" style={{ margin: '0 0 8px' }}><b>{picked.length} of {MAX_TILES}</b> picked</p>
      <div className="chip-row wrap" role="group" aria-label="Gauges">
        {options.map((o) => {
          const i = picked.indexOf(o.key);
          return (
            <button key={o.key} className={`chip ${i >= 0 ? 'on' : ''}`} aria-pressed={i >= 0} disabled={i < 0 && picked.length >= MAX_TILES} onClick={() => toggle(o.key)}>
              {i >= 0 && <span className="num" style={{ fontWeight: 600 }}>{i + 1}</span>}{o.label}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

/** Per-car warning limits. */
function AlertSettingsModal({ vehicle, onClose }: { vehicle: Vehicle; onClose: () => void }) {
  const [s, setS] = useState<AlertSettings>({ ...DEFAULT_ALERTS, ...vehicle.alerts });
  const set = (k: keyof AlertSettings, v: number | boolean) => setS({ ...s, [k]: v });
  const save = async () => {
    await db.vehicles.update(vehicle.id, { alerts: s });
    onClose();
  };
  const num = (k: 'coolantF' | 'oilF' | 'transF' | 'voltsLow' | 'voltsHigh', label: string, unit: string, step: number, hint: string) => (
    <label className="field">
      <span>{label}</span>
      <div className="row" style={{ gap: 8 }}>
        <input className="input num" type="number" inputMode="decimal" step={step} value={s[k]} disabled={!s.on} onChange={(e) => set(k, Number(e.target.value) || DEFAULT_ALERTS[k])} style={{ maxWidth: 120 }} />
        <span className="small dim">{unit}</span>
      </div>
      <div className="small faint">{hint}</div>
    </label>
  );
  return (
    <Modal title="Warnings while driving" onClose={onClose} footer={<><button className="btn ghost" onClick={() => setS({ ...DEFAULT_ALERTS })}>Reset</button><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <p className="small dim" style={{ marginTop: 0 }}>When a reading stays past its limit for 5 seconds, a red warning shows at the top of the screen{s.sound ? ' and a tone plays' : ''}. These limits are for {vehicle.nickname || `${vehicle.year} ${vehicle.model}`}.</p>
      <label className="row" style={{ gap: 8, margin: '8px 0' }}><input type="checkbox" checked={s.on} onChange={(e) => set('on', e.target.checked)} />Warn me while driving</label>
      <label className="row" style={{ gap: 8, margin: '8px 0 16px' }}><input type="checkbox" checked={s.sound} disabled={!s.on} onChange={(e) => set('sound', e.target.checked)} />Play a tone</label>
      <div className="stack" style={{ gap: 14 }}>
        {num('coolantF', 'Engine coolant above', '°F', 1, 'Normal is about 195–220°F.')}
        {num('oilF', 'Oil temperature above', '°F', 1, 'Normal is about 200–250°F.')}
        {/^(ford|lincoln|mercury)/i.test(vehicle.make) && num('transF', 'Transmission fluid above', '°F', 1, 'Normal is about 160–200°F. Above about 230°F the fluid wears out fast.')}
        {num('voltsLow', 'Charging voltage below', 'V', 0.1, 'With the engine running, normal is 13.5–14.8 V.')}
        {num('voltsHigh', 'Charging voltage above', 'V', 0.1, 'Above about 15 V the alternator may be overcharging.')}
      </div>
    </Modal>
  );
}

/** What live data needs, with this device's answer marked, and what to try when a connection fails. */
function AdapterHelp({ canBle, error }: { canBle: boolean; error?: string }) {
  const ios = isIos();
  const here = canBle ? 'works' : 'no';
  return (
    <div className={`adapter-help ${error ? 'failed' : ''}`}>
      {error ? (
        <>
          <div className="row" style={{ gap: 10 }}><AlertTriangle size={20} color="var(--bad)" /><h2>Couldn’t connect</h2></div>
          <p className="dim small">{error}</p>
          <ol className="try-list">
            <li>Turn the key to On or start the engine. Most adapters sleep when the car is off.</li>
            <li>Check the adapter’s light is on and it’s pushed fully into the port under the dash.</li>
            <li>Close other car apps on this device (Car Scanner, OBD Fusion). Only one app can use the adapter at a time.</li>
            <li>Still stuck? Unplug the adapter for 10 seconds, plug it back in and connect again.</li>
          </ol>
        </>
      ) : (
        <>
          <h2>Get live data</h2>
          <ul className="needs">
            <li><Bluetooth size={18} /><span><b>A Bluetooth LE adapter</b><span className="dim">Plugs in under the dash. Tested with the Veepeak OBDCheck BLE+.</span></span></li>
            <li className={!ios ? `here-${here}` : ''}><Laptop size={18} /><span><b>Chrome or Edge on a computer</b><span className="dim">{!ios ? (canBle ? 'This browser works.' : 'This browser can’t use Bluetooth. Open WrenchRookie in Chrome or Edge.') : 'Windows, Mac or Chromebook.'}</span></span></li>
            <li className={ios ? `here-${here}` : ''}><Smartphone size={18} /><span><b>Bluefy on iPhone</b><span className="dim">{ios ? (canBle ? 'You’re in Bluefy. You’re set.' : <>Safari can’t use Bluetooth. Get the free <a href="https://apps.apple.com/app/id1492822055" target="_blank" rel="noreferrer">Bluefy browser</a>, open this page there and sign in once.</>) : 'Safari can’t use Bluetooth; the free Bluefy browser can.'}</span></span></li>
          </ul>
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const { active } = useVehicles();
  const obd = useObd();
  const [vinMsg, setVinMsg] = useState<string>();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [explain, setExplain] = useState<string>();
  const { live, trip, status } = obd;
  const trips = useLiveQuery(() => (active ? db.trips.where('vehicleId').equals(active.id).toArray() : []), [active?.id]);
  const usualMpg = useMemo(() => (trips ? mpgHistory(trips)?.usual : undefined), [trips]);
  const connected = status === 'connected';
  const canBle = bluetoothSupported();

  if (!active)
    return <div className="card"><Empty icon={<Bluetooth size={22} />} title="Add your car to start"><Link to="/welcome" className="btn primary">Add your car</Link></Empty></div>;

  const picked = active.tiles?.length ? active.tiles : DEFAULT_TILES;
  // Once connected, leave out gauges this car doesn't send, and fill their places with ones it does.
  const sends = (k: string) => (k === 'mpg' ? obd.hasMpg !== false : !!PID_BY_KEY[k] && (obd.available.has(PID_BY_KEY[k].pid) || obd.available.has(k)));
  const tiles = connected && obd.available.size
    ? (() => {
        const kept = picked.filter(sends);
        for (const k of FILL_TILES) if (kept.length < picked.length && !kept.includes(k) && sends(k)) kept.push(k);
        return kept;
      })()
    : picked;
  const coolantF = live.coolant != null ? cToF(live.coolant) : null;
  const speedMph = live.speed != null ? kmhToMph(live.speed) : null;
  const est = trip ? trip.startOdometer + trip.miles : active.odometer;
  const fromCar = connected && obd.odometer && obd.odometer.source !== 'estimate';
  const env = {
    car: active.nickname || active.model,
    rpm: live.rpm,
    mph: speedMph,
    outsideF: live.p46 != null ? cToF(live.p46) : null,
    usualMpg,
    mpgEstimated: obd.mpgEstimated,
    alerts: active.alerts,
  };
  const tileInfo: TileInfo[] = tiles.flatMap((k): TileInfo[] => {
    if (k === 'mpg') {
      const v = obd.instantMpg;
      return [{ key: k, label: 'Instant MPG', value: fmt(v, 1), unit: 'mpg', num: v, est: obd.mpgEstimated, ctx: v != null ? gaugeContext('mpg', v, env) : undefined }];
    }
    const d = PID_BY_KEY[k];
    if (!d) return [];
    const raw = live[k];
    const r = raw == null ? null : usReading(d, raw);
    return [{ key: k, label: TILE_NAMES[k] ?? d.label, value: r ? `${/^p0[6-9]$/.test(k) && r.value > 0 ? '+' : ''}${fmtValue(r.value, r.unit)}` : '—', unit: r?.unit === 'count' ? '' : r?.unit ?? '', num: r?.value ?? null, ctx: r ? gaugeContext(k, r.value, env) : undefined }];
  });
  const explaining = tileInfo.find((t) => t.key === explain && t.ctx);

  const readVin = async () => {
    const vin = await obd.readVin().catch(() => null);
    if (vin) {
      await db.vehicles.update(active.id, { vin });
      setVinMsg(`VIN ${vin} saved to this vehicle.`);
    } else setVinMsg('The car did not return a VIN.');
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Drive</h1>
          {!connected && <p className="dim">Plug in the adapter, turn the key, then connect.</p>}
        </div>
        <div className="row wrap">
          <button className="btn ghost" onClick={() => setAlertsOpen(true)} title="Warning limits"><Bell size={16} />Warnings</button>
          {connected ? (
            <>
              {!obd.isDemo && <button className="btn" onClick={readVin}><Fingerprint size={16} />Read VIN</button>}
              <button className="btn danger" onClick={obd.disconnect}><Power size={16} />Disconnect</button>
            </>
          ) : (
            <>
              <button className={`btn ${canBle ? '' : 'primary'}`} onClick={() => obd.connect('demo', active.id)} disabled={status === 'connecting'}><PlayCircle size={16} />Try demo</button>
              {canBle && (
                <button className="btn primary" onClick={() => obd.connect('ble', active.id)} disabled={status === 'connecting'}>
                  <Bluetooth size={16} />{status === 'connecting' ? 'Connecting…' : 'Connect adapter'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {!connected && <AdapterHelp canBle={canBle} error={obd.error} />}
      {connected && obd.error && (
        <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{obd.error}</div></div>
      )}
      {vinMsg && <div className="banner"><Fingerprint size={18} color="var(--info)" /><div className="small">{vinMsg}</div></div>}

      <div className="gauges cluster">
        <Gauge label="Engine" value={live.rpm} max={7000} redFrom={6000} unit="rpm" />
        <Gauge label="Speed" value={speedMph} max={120} unit="mph" />
        <Gauge label="Coolant" value={coolantF} min={100} max={260} redFrom={230} unit="°F" />
      </div>

      <div className="row" style={{ justifyContent: 'space-between', margin: '4px 0 -4px' }}>
        <span className="group-title" style={{ margin: 0 }}>Gauges</span>
        <button className="btn ghost sm" onClick={() => setPicking(true)}><SlidersHorizontal size={15} />Choose</button>
      </div>
      <div className="grid grid-4">
        {tileInfo.map((t) => <Tile key={t.key} t={t} onOpen={() => setExplain(t.key)} />)}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>This drive</h2>
          <div className="row wrap" style={{ gap: 6 }}>
            {trip && !obd.isDemo && obd.gps === 'on' && <span className="pill"><MapPin size={12} />Route</span>}
            {trip && <span className="pill info"><span className="dot" />{obd.isDemo ? 'Demo, not saved' : 'Recording'}</span>}
          </div>
        </div>
        <div className="grid grid-4">
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Distance</span><span className="stat-value">{trip ? trip.miles.toFixed(2) : '—'}<small>mi</small></span></div>
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Average</span><span className="stat-value">{trip && trip.gallons > 0.001 ? (trip.miles / trip.gallons).toFixed(1) : '—'}<small>mpg</small></span></div>
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Time</span><span className="stat-value">{trip ? <Duration since={trip.startedAt} /> : '—'}</span></div>
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">{fromCar ? 'Odometer' : 'Est. odometer'}</span><span className="stat-value">{fmtMiles(est)}<small>mi</small></span>{connected && obd.odometer && <span className={`small ${fromCar ? '' : 'faint'}`} style={{ color: fromCar ? 'var(--ok)' : undefined }}>{fromCar ? 'Read from the car' : 'Counted from drives'}</span>}</div>
        </div>
        {connected && obd.odometer && !obd.isDemo && (
          <p className="small faint" style={{ margin: '12px 0 0' }}>
            {fromCar
              ? `Your ${active.make} reported ${fmtMiles(obd.odometer.start)} mi when you connected, so its mileage is up to date. It keeps counting as you drive.`
              : `Your ${active.make} doesn’t share its odometer over the adapter, so WrenchRookie adds the distance of each drive to the mileage you entered. Correct it on the car page any time.`}
          </p>
        )}
        {trip && !obd.isDemo && <p className="small faint" style={{ margin: '12px 0 0' }}>Every sensor is saved with this drive when you disconnect. Find it under your car's Drives.{obd.gps === 'denied' ? ' Location is off, so the route isn’t saved.' : ''}</p>}

      </div>

      <AllSensors />
      {picking && <GaugePicker vehicle={active} current={picked} onClose={() => setPicking(false)} />}
      {explaining && <GaugeSheet t={explaining} onClose={() => setExplain(undefined)} />}
      {alertsOpen && <AlertSettingsModal vehicle={active} onClose={() => setAlertsOpen(false)} />}
    </>
  );
}
