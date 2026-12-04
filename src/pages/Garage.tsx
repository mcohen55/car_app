import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Car, Fuel, Gauge as GaugeIcon, Pencil, Plus, Route as RouteIcon, ScanLine, Wrench } from 'lucide-react';
import { db, today, type Vehicle } from '../db';
import { templateFor } from '../data/schedules';
import { fuelEconomy } from '../lib/maintenance';
import { useVehicles, vehicleTitle } from '../state/vehicle';
import { useDueList } from '../state/useDue';
import { DuePill, Empty, Field, Modal, fmtDate, fmtMiles } from '../components/ui';

const PRESETS = [
  { label: '2017 Ford Explorer Platinum', year: 2017, make: 'Ford', model: 'Explorer', trim: 'Platinum', engine: '3.5L EcoBoost V6' },
  { label: '2011 Honda CR-V', year: 2011, make: 'Honda', model: 'CR-V', trim: '', engine: '2.4L I4' },
];

export function VehicleForm({ vehicle, onClose }: { vehicle?: Vehicle; onClose: () => void }) {
  const { setActiveId } = useVehicles();
  const [f, setF] = useState({
    nickname: vehicle?.nickname ?? '',
    year: vehicle?.year ? String(vehicle.year) : '',
    make: vehicle?.make ?? '',
    model: vehicle?.model ?? '',
    trim: vehicle?.trim ?? '',
    engine: vehicle?.engine ?? '',
    vin: vehicle?.vin ?? '',
    odometer: vehicle ? String(vehicle.odometer) : '',
    inServiceDate: vehicle?.inServiceDate ?? '',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const valid = f.year && f.make && f.model && f.odometer !== '';

  const save = async () => {
    const base = {
      nickname: f.nickname.trim(),
      year: Number(f.year),
      make: f.make.trim(),
      model: f.model.trim(),
      trim: f.trim.trim() || undefined,
      engine: f.engine.trim() || undefined,
      vin: f.vin.trim().toUpperCase() || undefined,
      odometer: Number(f.odometer),
      inServiceDate: f.inServiceDate || undefined,
    };
    if (vehicle) {
      await db.vehicles.update(vehicle.id, { ...base, odometerUpdatedAt: new Date().toISOString() });
    } else {
      const t = templateFor(base);
      const id = await db.vehicles.add({
        ...base,
        odometerUpdatedAt: new Date().toISOString(),
        templateId: t.id,
        schedule: t.items,
        createdAt: new Date().toISOString(),
      } as Vehicle);
      setActiveId(id as number);
    }
    onClose();
  };

  return (
    <Modal
      title={vehicle ? 'Edit vehicle' : 'Add a vehicle'}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!valid} onClick={save}>{vehicle ? 'Save' : 'Add vehicle'}</button>
        </>
      }
    >
      {!vehicle && (
        <div className="stack">
          <span className="small dim">Quick start</span>
          <div className="row wrap">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                className="btn sm"
                onClick={() => setF({ ...f, year: String(p.year), make: p.make, model: p.model, trim: p.trim, engine: p.engine })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-3">
        <Field label="Year"><input className="input" inputMode="numeric" value={f.year} onChange={set('year')} placeholder="2017" /></Field>
        <Field label="Make"><input className="input" value={f.make} onChange={set('make')} placeholder="Ford" /></Field>
        <Field label="Model"><input className="input" value={f.model} onChange={set('model')} placeholder="Explorer" /></Field>
      </div>
      <div className="grid grid-2">
        <Field label="Trim"><input className="input" value={f.trim} onChange={set('trim')} placeholder="Platinum" /></Field>
        <Field label="Engine"><input className="input" value={f.engine} onChange={set('engine')} placeholder="3.5L V6" /></Field>
      </div>
      <div className="grid grid-2">
        <Field label="Current odometer (miles)"><input className="input" inputMode="numeric" value={f.odometer} onChange={set('odometer')} placeholder="84,500" /></Field>
        <Field label="Nickname (optional)"><input className="input" value={f.nickname} onChange={set('nickname')} placeholder="My Explorer" /></Field>
      </div>
      <div className="grid grid-2">
        <Field label="VIN (optional)" hint="The Live tab can read it from the car."><input className="input mono" value={f.vin} onChange={set('vin')} maxLength={17} /></Field>
        <Field label="First sold / in-service date (optional)" hint="Used for time-based first services."><input className="input" type="date" value={f.inServiceDate} onChange={set('inServiceDate')} /></Field>
      </div>
    </Modal>
  );
}

function OdometerModal({ vehicle, onClose }: { vehicle: Vehicle; onClose: () => void }) {
  const [val, setVal] = useState(vehicle.odometer ? String(vehicle.odometer) : '');
  const save = async () => {
    await db.vehicles.update(vehicle.id, { odometer: Number(val), odometerUpdatedAt: new Date().toISOString() });
    onClose();
  };
  return (
    <Modal title="Update odometer" onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={!val}>Save</button></>}>
      <Field label="Miles on the dash right now">
        <input className="input lg" autoFocus inputMode="numeric" value={val} onChange={(e) => setVal(e.target.value.replace(/[^\d]/g, ''))} />
      </Field>
      <p className="small dim">When the adapter is connected, the app adds the miles you drive on top of this reading.</p>
    </Modal>
  );
}

function FuelModal({ vehicle, onClose }: { vehicle: Vehicle; onClose: () => void }) {
  const [f, setF] = useState({ date: today(), odometer: String(vehicle.odometer), gallons: '', price: '', full: true });
  const save = async () => {
    const odometer = Number(f.odometer);
    await db.fuel.add({ vehicleId: vehicle.id, date: f.date, odometer, gallons: Number(f.gallons), pricePerGallon: f.price ? Number(f.price) : undefined, full: f.full } as never);
    if (odometer > vehicle.odometer) await db.vehicles.update(vehicle.id, { odometer, odometerUpdatedAt: new Date().toISOString() });
    onClose();
  };
  return (
    <Modal title="Log a fill-up" onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!f.gallons || !f.odometer} onClick={save}>Save fill-up</button></>}>
      <div className="grid grid-2">
        <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Odometer"><input className="input" inputMode="numeric" value={f.odometer} onChange={(e) => setF({ ...f, odometer: e.target.value })} /></Field>
        <Field label="Gallons"><input className="input" inputMode="decimal" autoFocus value={f.gallons} onChange={(e) => setF({ ...f, gallons: e.target.value })} placeholder="15.2" /></Field>
        <Field label="Price per gallon (optional)"><input className="input" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="3.29" /></Field>
      </div>
      <label className="check">
        <input type="checkbox" checked={f.full} onChange={(e) => setF({ ...f, full: e.target.checked })} />
        <span>Filled the tank all the way<br /><small className="dim">MPG is calculated between full fill-ups.</small></span>
      </label>
    </Modal>
  );
}

function VehicleOverview({ vehicle }: { vehicle: Vehicle }) {
  const [modal, setModal] = useState<'odo' | 'fuel' | 'edit' | null>(null);
  const due = useDueList(vehicle);
  const fills = useLiveQuery(() => db.fuel.where('vehicleId').equals(vehicle.id).toArray(), [vehicle.id]);
  const trips = useLiveQuery(() => db.trips.where('vehicleId').equals(vehicle.id).reverse().sortBy('startedAt'), [vehicle.id]);
  const lastScan = useLiveQuery(() => db.scans.where('vehicleId').equals(vehicle.id).reverse().sortBy('date').then((s) => s[0]), [vehicle.id]);

  const mpgs = fills ? fuelEconomy(fills) : [];
  const avgMpg = mpgs.length ? mpgs.reduce((a, b) => a + b.mpg, 0) / mpgs.length : undefined;
  const lastMpg = mpgs.at(-1)?.mpg;
  const tripMiles = (trips ?? []).reduce((a, t) => a + t.miles, 0);
  const overdue = due?.filter((d) => d.state === 'overdue').length ?? 0;
  const soon = due?.filter((d) => d.state === 'soon').length ?? 0;
  const unknown = due?.filter((d) => d.state === 'unknown').length ?? 0;
  const needsSetup = overdue + soon === 0 && unknown > 0;
  const codes = lastScan ? lastScan.stored.length + lastScan.pending.length : undefined;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{vehicle.nickname || vehicleTitle(vehicle)}</h1>
          <p className="dim">
            {[vehicle.nickname ? vehicleTitle(vehicle) : null, vehicle.trim, vehicle.engine].filter(Boolean).join(' · ')}
            {vehicle.vin && <span className="mono faint"> · {vehicle.vin}</span>}
          </p>
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => setModal('fuel')}><Fuel size={16} />Log fill-up</button>
          <button className="btn" onClick={() => setModal('edit')}><Pencil size={16} />Edit</button>
        </div>
      </div>

      {!vehicle.odometer && (
        <div className="banner warn">
          <GaugeIcon size={18} color="var(--warn)" />
          <div className="small" style={{ flex: 1 }}>What does the odometer read? Maintenance reminders need the current mileage.</div>
          <button className="btn primary" onClick={() => setModal('odo')}>Enter mileage</button>
        </div>
      )}

      <div className="grid grid-4">
        <button className="card stack" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setModal('odo')}>
          <span className="stat-label">Odometer</span>
          <span className="stat-value">{vehicle.odometer ? fmtMiles(vehicle.odometer) : '—'}<small>mi</small></span>
          <span className="small faint">Updated {fmtDate(vehicle.odometerUpdatedAt)} · tap to update</span>
        </button>
        <div className="card stack">
          <span className="stat-label">Fuel economy</span>
          <span className="stat-value">{avgMpg ? avgMpg.toFixed(1) : '—'}<small>mpg avg</small></span>
          <span className="small faint">{lastMpg ? `Last tank ${lastMpg.toFixed(1)} mpg` : 'Log two full fill-ups to see MPG'}</span>
        </div>
        <Link to="/maintenance" className="card stack" style={{ textDecoration: 'none' }}>
          <span className="stat-label">Maintenance</span>
          {needsSetup ? (
            <>
              <span className="stat-value">{unknown}<small>to set up</small></span>
              <span className="small faint">Enter when each was last done to see what’s next</span>
            </>
          ) : (
            <>
              <span className="stat-value" style={overdue ? { color: 'var(--bad)' } : undefined}>{overdue + soon}<small>{overdue ? `${overdue} overdue` : 'due soon'}</small></span>
              <span className="small faint">{unknown ? `${unknown} item${unknown === 1 ? '' : 's'} still need a last-done date` : 'Everything else is up to date'}</span>
            </>
          )}
        </Link>
        <Link to="/diagnostics" className="card stack" style={{ textDecoration: 'none' }}>
          <span className="stat-label">Trouble codes</span>
          <span className="stat-value">{codes ?? '—'}<small>{codes === undefined ? 'not scanned' : 'last scan'}</small></span>
          <span className="small faint">{lastScan ? `Scanned ${fmtDate(lastScan.date)}` : 'Connect the adapter to scan'}</span>
        </Link>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head">
            <h2>Up next</h2>
            <Link to="/maintenance" className="btn ghost sm">See all</Link>
          </div>
          <div className="list">
            {due?.slice(0, 4).map((d) => (
              <div key={d.item.id} className="list-item">
                <Wrench size={18} className="faint" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{d.item.name}</div>
                  <div className="small dim">
                    {d.state === 'unknown'
                      ? 'Log when this was last done'
                      : [
                          d.milesLeft !== undefined && (d.milesLeft <= 0 ? `${fmtMiles(-d.milesLeft)} mi over` : `in ${fmtMiles(d.milesLeft)} mi`),
                          d.dueOn && `by ${fmtDate(d.dueOn)}`,
                        ].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <DuePill state={d.state} />
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Recent drives</h2>
            <Link to="/dashboard" className="btn ghost sm"><GaugeIcon size={15} />Go live</Link>
          </div>
          {trips?.length ? (
            <div className="list">
              {trips.slice(0, 4).map((t) => (
                <div key={t.id} className="list-item">
                  <RouteIcon size={18} className="faint" />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{t.miles.toFixed(1)} mi</div>
                    <div className="small dim">{new Date(t.startedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                  {t.avgMpg && <span className="pill">{t.avgMpg} mpg</span>}
                </div>
              ))}
              <div className="small faint" style={{ paddingTop: 10 }}>{tripMiles.toFixed(0)} miles logged by the adapter in total</div>
            </div>
          ) : (
            <Empty icon={<ScanLine size={22} />} title="No drives yet">
              <p className="small dim">Plug in your Veepeak, open the Live tab and press Connect. Each drive is logged and added to your odometer.</p>
            </Empty>
          )}
        </div>
      </div>

      {modal === 'odo' && <OdometerModal vehicle={vehicle} onClose={() => setModal(null)} />}
      {modal === 'fuel' && <FuelModal vehicle={vehicle} onClose={() => setModal(null)} />}
      {modal === 'edit' && <VehicleForm vehicle={vehicle} onClose={() => setModal(null)} />}
    </>
  );
}

export default function GaragePage() {
  const { vehicles, active } = useVehicles();
  const [adding, setAdding] = useState(false);
  if (vehicles === undefined) return null;
  return (
    <>
      {active ? (
        <VehicleOverview vehicle={active} />
      ) : (
        <div className="card">
          <Empty icon={<Car size={24} />} title="Add your first vehicle">
            <p className="dim" style={{ maxWidth: 420 }}>
              Start with the car and its current mileage. The app loads the factory maintenance schedule for it, and you can connect your OBD-II adapter for live data.
            </p>
            <button className="btn primary lg" onClick={() => setAdding(true)}><Plus size={18} />Add vehicle</button>
          </Empty>
        </div>
      )}
      {active && (
        <div className="row">
          <button className="btn ghost" onClick={() => setAdding(true)}><Plus size={16} />Add another vehicle</button>
        </div>
      )}
      {adding && <VehicleForm onClose={() => setAdding(false)} />}
    </>
  );
}
