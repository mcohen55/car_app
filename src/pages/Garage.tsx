import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, Download, Fuel, Pencil } from 'lucide-react';
import { CarScannerImportModal } from '../components/CarScannerImport';
import { driveWhen } from '../lib/drives';
import { db, today, type Vehicle } from '../db';
import { templateFor } from '../data/schedules';
import { fuelEconomy } from '../lib/maintenance';
import { useVehicles } from '../state/vehicle';
import { useDueList, useServices } from '../state/useDue';
import { money } from '../lib/scan';
import { Field, Modal, fmtDate, fmtMiles } from '../components/ui';
import { LogServiceModal } from './Maintenance';
import type { DueStatus } from '../lib/maintenance';
import { paintsFor } from '../data/paints';
import { CarArt } from '../components/CarArt';
import { loadPicture } from '../lib/picture';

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
    paint: vehicle?.paint ?? '',
    picture: vehicle?.picture ?? '',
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
      paint: f.paint || undefined,
      picture: f.picture || undefined,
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
      {f.make && f.model && (
        <div className="stack paint-pick">
          <div className="paint-preview"><CarArt vehicle={{ make: f.make, model: f.model, paint: f.paint || paintsFor(f)[0].name, picture: f.picture }} /></div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="field-label">Picture</span>
            <span className="row" style={{ gap: 8 }}>
              {f.picture && <button type="button" className="btn ghost sm" onClick={() => setF({ ...f, picture: '' })}>Remove</button>}
              <label className="btn sm">
                {f.picture ? 'Change' : 'Upload'}
                <input type="file" accept="image/*" hidden onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) { const picture = await loadPicture(file); setF((cur) => ({ ...cur, picture })); } }} />
              </label>
            </span>
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="field-label">Color</span>
            <span className="dim small">{f.paint || 'Pick one'}</span>
          </div>
          <div className="swatches" role="radiogroup" aria-label="Color">
            {paintsFor(f).map((p) => (
              <button key={p.name} type="button" role="radio" aria-checked={f.paint === p.name} className={`swatch ${f.paint === p.name ? 'on' : ''}`} onClick={() => setF({ ...f, paint: p.name })}>
                <i style={{ background: p.hex }} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-2">
        <Field label="Current odometer (miles)"><input className="input" inputMode="numeric" value={f.odometer} onChange={set('odometer')} placeholder="84,500" /></Field>
        <Field label="Nickname (optional)"><input className="input" value={f.nickname} onChange={set('nickname')} placeholder="My Explorer" /></Field>
      </div>
      <div className="grid grid-2">
        <Field label="VIN (optional)"><input className="input mono" value={f.vin} onChange={set('vin')} maxLength={17} /></Field>
        <Field label="In-service date (optional)"><input className="input" type="date" value={f.inServiceDate} onChange={set('inServiceDate')} /></Field>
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
        <span>Filled the tank</span>
      </label>
    </Modal>
  );
}

function dueText(d: DueStatus) {
  if (d.milesLeft !== undefined) return d.milesLeft <= 0 ? `${fmtMiles(-d.milesLeft)} mi over` : `In ${fmtMiles(d.milesLeft)} mi`;
  if (d.dueOn) return `By ${fmtDate(d.dueOn)}`;
  return '';
}

function Ring({ progress, state }: { progress: number; state: DueStatus['state'] }) {
  const c = 2 * Math.PI * 30;
  const color = state === 'overdue' ? 'var(--dot-bad)' : state === 'soon' ? 'var(--dot-warn)' : 'var(--dot-ok)';
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true" style={{ flex: 'none' }}>
      <circle cx="38" cy="38" r="30" fill="none" stroke="var(--bg-elev-2)" strokeWidth="9" />
      <circle cx="38" cy="38" r="30" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0.04, progress)))} transform="rotate(-90 38 38)" />
    </svg>
  );
}

function VehicleOverview({ vehicle }: { vehicle: Vehicle }) {
  const [modal, setModal] = useState<'odo' | 'fuel' | 'edit' | 'log' | 'import' | null>(null);
  const due = useDueList(vehicle);
  const fills = useLiveQuery(() => db.fuel.where('vehicleId').equals(vehicle.id).toArray(), [vehicle.id]);
  const history = useServices(vehicle.id);
  const trips = useLiveQuery(() => db.trips.where('vehicleId').equals(vehicle.id).reverse().sortBy('startedAt'), [vehicle.id]);
  const lastScan = useLiveQuery(() => db.scans.where('vehicleId').equals(vehicle.id).reverse().sortBy('date').then((s) => s[0]), [vehicle.id]);

  const mpgs = fills ? fuelEconomy(fills) : [];
  const avgMpg = mpgs.length ? mpgs.reduce((a, b) => a + b.mpg, 0) / mpgs.length : undefined;
  const codes = lastScan && !lastScan.cleared ? new Set([...lastScan.stored, ...lastScan.pending]).size : undefined;
  const known = (due ?? []).filter((d) => d.state !== 'unknown');
  const hero = known[0];
  const upNext = known.slice(1, 5);
  const unknown = (due ?? []).filter((d) => d.state === 'unknown').length;

  return (
    <>
      <div className="page-head">
        <h1>{vehicle.nickname || vehicle.model}</h1>
        <button className="btn sm" onClick={() => setModal('edit')}><Pencil size={15} />Edit</button>
      </div>

      {hero && (
        <div className="card hero-due">
          <Ring progress={hero.progress ?? 0.5} state={hero.state} />
          <div className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <span className={`hero-state ${hero.state}`}>{hero.state === 'overdue' ? 'Overdue' : hero.state === 'soon' ? 'Due soon' : 'Next up'}</span>
            <span className="hero-name">{hero.item.name}</span>
            <span className="dim">{dueText(hero)}</span>
            <div className="row" style={{ marginTop: 10, gap: 8 }}>
              <button className="btn primary" onClick={() => setModal('log')}>Mark done</button>
              <Link className="btn" to={`/fix/new?item=${hero.item.id}`}>How to</Link>
            </div>
          </div>
        </div>
      )}

      <div className="tiles">
        <button className="tile" onClick={() => setModal('odo')}>
          <span className="stat-label">Miles</span>
          <span className="tile-value">{vehicle.odometer ? fmtMiles(vehicle.odometer) : 'Add'}</span>
        </button>
        {avgMpg !== undefined ? (
          <div className="tile"><span className="stat-label">MPG</span><span className="tile-value">{avgMpg.toFixed(1)}</span></div>
        ) : (
          <button className="tile" onClick={() => setModal('fuel')}><span className="stat-label">MPG</span><span className="tile-value accent">Log fill-up</span></button>
        )}
        <Link className="tile" to="/diagnostics">
          <span className="stat-label">Codes</span>
          <span className="tile-value row" style={{ gap: 8 }}>{codes === undefined ? 'Scan' : <><i className={`status-dot ${codes ? 'overdue' : 'ok'}`} />{codes || 'None'}</>}</span>
        </Link>
      </div>

      <div className="grid grid-2">
        <section className="section">
          <div className="group-title">Up next<Link to="/maintenance">See all</Link></div>
          <div className="group">
            {upNext.map((d) => (
              <Link key={d.item.id} to="/maintenance" className="group-row">
                <i className={`status-dot ${d.state}`} />
                <span style={{ flex: 1, minWidth: 0 }}>{d.item.name}</span>
                <span className="dim">{dueText(d).replace(/^In /, '')}</span>
              </Link>
            ))}
            {unknown > 0 && (
              <Link to="/maintenance" className="group-row">
                <span style={{ flex: 1 }}>Add past service</span>
                <span className="count-badge">{unknown}</span>
                <ChevronRight size={16} className="chev" />
              </Link>
            )}
          </div>
          <div className="group-title">Service history<Link to="/maintenance#history">See all</Link></div>
          <div className="group">
            {history?.length ? (
              history.slice(0, 3).map((s) => (
                <Link key={s.id} to="/maintenance#history" className="group-row">
                  <span className="dim" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtDate(s.date)}</span>
                  <span className="one-line" style={{ flex: 1, minWidth: 0 }}>{s.itemIds.map((id) => vehicle.schedule.find((i) => i.id === id)?.name ?? id).join(', ') || s.summary || 'Repair'}</span>
                  {s.cost != null && <span className="dim">{money(s.cost)}</span>}
                </Link>
              ))
            ) : (
              <Link to="/maintenance#history" className="group-row"><span style={{ flex: 1 }}>Nothing logged yet</span><ChevronRight size={16} className="chev" /></Link>
            )}
          </div>
        </section>
        <section className="section">
          <div className="group-title">Recent drives{trips?.length ? <Link to="/car/drives">See all</Link> : <Link to="/dashboard">Drive</Link>}</div>
          <div className="group">
            {trips?.length ? (
              trips.slice(0, 4).map((t) => (
                <Link key={t.id} to={`/car/drives/${t.id}`} className="group-row">
                  <span style={{ flex: 1, minWidth: 0 }} className="one-line">{driveWhen(t)}</span>
                  <span className="dim" style={{ whiteSpace: 'nowrap' }}>{t.miles.toFixed(1)} mi{t.avgMpg ? ` · ${t.avgMpg} mpg` : ''}</span>
                  <ChevronRight size={16} className="chev" />
                </Link>
              ))
            ) : (
              <Link to="/dashboard" className="group-row"><span style={{ flex: 1 }}>No drives yet</span><ChevronRight size={16} className="chev" /></Link>
            )}
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn" onClick={() => setModal('import')}><Download size={16} />Import from Car Scanner</button>
            <button className="btn" onClick={() => setModal('fuel')}><Fuel size={16} />Log fill-up</button>
          </div>
        </section>
      </div>

      {modal === 'import' && <CarScannerImportModal vehicle={vehicle} onClose={() => setModal(null)} />}
      {modal === 'odo' && <OdometerModal vehicle={vehicle} onClose={() => setModal(null)} />}
      {modal === 'fuel' && <FuelModal vehicle={vehicle} onClose={() => setModal(null)} />}
      {modal === 'edit' && <VehicleForm vehicle={vehicle} onClose={() => setModal(null)} />}
      {modal === 'log' && hero && <LogServiceModal vehicle={vehicle} preselect={[hero.item.id]} onClose={() => setModal(null)} />}
    </>
  );
}

export default function GaragePage() {
  const { vehicles, active } = useVehicles();
  const [adding, setAdding] = useState(false);
  if (vehicles === undefined) return null;
  if (!active) return <Navigate to="/" replace />;
  return (
    <>
      <VehicleOverview vehicle={active} />
      {adding && <VehicleForm onClose={() => setAdding(false)} />}
    </>
  );
}
