import { Link } from 'react-router-dom';
import { AlertTriangle, Bluetooth, Fingerprint, Laptop, PlayCircle, Power, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useObd } from '../state/obd';
import { useVehicles } from '../state/vehicle';
import { bluetoothSupported } from '../lib/obd/elm327';
import { cToF, kmhToMph } from '../lib/obd/pids';
import { db } from '../db';
import { Empty, Gauge, fmtMiles } from '../components/ui';

const isIos = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

function Tile({ label, value, unit, warn }: { label: string; value: string; unit?: string; warn?: boolean }) {
  return (
    <div className="card stack" style={{ gap: 4 }}>
      <span className="stat-label">{label}</span>
      <span className="stat-value" style={{ fontSize: 24, color: warn ? 'var(--bad)' : undefined }}>
        {value}
        {unit && <small>{unit}</small>}
      </span>
    </div>
  );
}

const fmt = (v: number | null | undefined, d = 0) => (v == null ? '—' : v.toFixed(d));

function Duration({ since }: { since: number }) {
  const s = Math.floor((Date.now() - since) / 1000);
  return <>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</>;
}

export default function DashboardPage() {
  const { active } = useVehicles();
  const obd = useObd();
  const [vinMsg, setVinMsg] = useState<string>();
  const { live, trip, status } = obd;
  const connected = status === 'connected';
  const canBle = bluetoothSupported();

  if (!active)
    return <div className="card"><Empty icon={<Bluetooth size={22} />} title="Add a vehicle first"><Link to="/" className="btn primary">Go to Garage</Link></Empty></div>;

  const coolantF = live.coolant != null ? cToF(live.coolant) : null;
  const speedMph = live.speed != null ? kmhToMph(live.speed) : null;
  const est = trip ? trip.startOdometer + trip.miles : active.odometer;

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
          <h1>Live data</h1>
          <p className="dim">{connected ? (obd.isDemo ? 'Showing simulated data so you can try the app.' : `Connected to ${obd.deviceName}.`) : 'Plug the adapter into the port under the dash, turn the ignition on, then connect.'}</p>
        </div>
        <div className="row wrap">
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

      {!canBle && !connected && (
        <div className="banner">
          {isIos() ? <Smartphone size={18} color="var(--info)" /> : <Laptop size={18} color="var(--info)" />}
          <div className="small">
            {isIos()
              ? 'iPhone browsers can’t talk to Bluetooth adapters. The iPhone app version will handle this; until then, use Chrome or Edge on your computer, or try the demo.'
              : 'This browser doesn’t support Bluetooth. Open the app in Chrome or Edge on your computer.'}
          </div>
        </div>
      )}
      {obd.error && (
        <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{obd.error}</div></div>
      )}
      {vinMsg && <div className="banner"><Fingerprint size={18} color="var(--info)" /><div className="small">{vinMsg}</div></div>}

      <div className="gauges">
        <Gauge label="Engine" value={live.rpm} max={7000} redFrom={6000} unit="rpm" />
        <Gauge label="Speed" value={speedMph} max={120} unit="mph" />
        <Gauge label="Coolant" value={coolantF} min={100} max={260} redFrom={230} unit="°F" />
      </div>

      <div className="grid grid-4">
        <Tile label="Instant MPG" value={fmt(obd.instantMpg, 1)} unit="mpg" />
        <Tile label="Throttle" value={fmt(live.throttle)} unit="%" />
        <Tile label="Engine load" value={fmt(live.load)} unit="%" />
        <Tile label="Battery" value={fmt(live.voltage, 1)} unit="V" warn={live.voltage != null && (live.voltage < 12 || live.voltage > 15)} />
        <Tile label="Fuel level" value={fmt(live.fuelLevel)} unit="%" />
        <Tile label="Intake air" value={fmt(live.intakeTemp != null ? cToF(live.intakeTemp) : null)} unit="°F" />
        <Tile label="Oil temp" value={fmt(live.oilTemp != null ? cToF(live.oilTemp) : null)} unit="°F" />
        <Tile label="Air flow" value={fmt(live.maf, 1)} unit="g/s" />
      </div>

      <div className="card">
        <div className="card-head">
          <h2>This drive</h2>
          {trip && <span className="pill info"><span className="dot" />Recording</span>}
        </div>
        <div className="grid grid-4">
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Distance</span><span className="stat-value">{trip ? trip.miles.toFixed(2) : '—'}<small>mi</small></span></div>
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Average</span><span className="stat-value">{trip && trip.gallons > 0.001 ? (trip.miles / trip.gallons).toFixed(1) : '—'}<small>mpg</small></span></div>
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Time</span><span className="stat-value">{trip ? <Duration since={trip.startedAt} /> : '—'}</span></div>
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Est. odometer</span><span className="stat-value">{fmtMiles(est)}<small>mi</small></span></div>
        </div>
        <p className="small faint" style={{ marginTop: 12 }}>
          Distance is measured from the speed signal. When you disconnect, the drive is saved and added to your odometer. Your Explorer and CR-V don’t report the odometer directly, so correct it now and then from the Garage tab.
        </p>
      </div>
    </>
  );
}
