import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus } from 'lucide-react';
import { db, type Vehicle } from '../db';
import { fuelEconomy } from '../lib/maintenance';
import { useVehicles } from '../state/vehicle';
import { useDueList } from '../state/useDue';
import { CarArt } from '../components/CarArt';
import { fmtMiles } from '../components/ui';
import { VehicleForm } from './Garage';

function Specs({ vehicle }: { vehicle: Vehicle }) {
  const due = useDueList(vehicle);
  const fills = useLiveQuery(() => db.fuel.where('vehicleId').equals(vehicle.id).toArray(), [vehicle.id]);
  const lastScan = useLiveQuery(() => db.scans.where('vehicleId').equals(vehicle.id).reverse().sortBy('date').then((s) => s[0]), [vehicle.id]);
  const mpgs = fills ? fuelEconomy(fills) : [];
  const avg = mpgs.length ? mpgs.reduce((a, b) => a + b.mpg, 0) / mpgs.length : undefined;
  const next = due?.find((d) => d.state !== 'unknown');
  const codes = lastScan && !lastScan.cleared ? new Set([...lastScan.stored, ...lastScan.pending]).size : undefined;

  const rows: [string, React.ReactNode][] = [];
  if (vehicle.odometer) rows.push(['Odometer', `${fmtMiles(vehicle.odometer)} mi`]);
  if (avg) rows.push(['Avg MPG', avg.toFixed(1)]);
  if (next)
    rows.push([
      'Next service',
      <span className="spec-due">
        <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}><i className={`status-dot ${next.state}`} /><span className="one-line">{next.item.name}</span></span>
        {next.milesLeft !== undefined && <span className="dim small">{next.milesLeft <= 0 ? 'Now' : `In ${fmtMiles(next.milesLeft)} mi`}</span>}
      </span>,
    ]);
  if (codes !== undefined)
    rows.push(['Codes', <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}><i className={`status-dot ${codes ? 'overdue' : 'ok'}`} />{codes ? `${codes} found` : 'None'}</span>]);
  if (!rows.length) return null;
  return (
    <div className="group">
      {rows.map(([k, v]) => (
        <div key={k} className="group-row">
          <span className="dim" style={{ whiteSpace: 'nowrap' }}>{k}</span>
          <span className="group-value">{v}</span>
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  const { vehicles, active, setActiveId } = useVehicles();
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  if (vehicles === undefined) return null;

  if (!active)
    return (
      <div className="showroom-empty">
        <h1>Garage</h1>
        <button className="add-bay" onClick={() => setAdding(true)}>
          <Plus size={28} />
          Add your car
        </button>
        {adding && <VehicleForm onClose={() => setAdding(false)} />}
      </div>
    );

  const sub = [active.trim, active.paint].filter(Boolean).join(' · ');
  return (
    <div className="showroom">
      <section className="stage">
        <div className="stage-title">
          <div className="dim">{active.year} {active.make}</div>
          <h1>{active.nickname || active.model}</h1>
          {sub && <div className="dim">{sub}</div>}
        </div>
        <button className="stage-car" onClick={() => nav('/car')} aria-label={`Open ${active.model}`}>
          <CarArt vehicle={active} />
        </button>
      </section>
      <aside className="showroom-side">
        <Specs vehicle={active} />
        <button className="btn primary lg" onClick={() => nav('/car')}>Open {active.nickname || active.model}</button>
      </aside>
      <nav className="car-strip" aria-label="Your cars">
        {vehicles.map((v) => (
          <button key={v.id} className={`strip-car ${v.id === active.id ? 'on' : ''}`} onClick={() => (v.id === active.id ? nav('/car') : setActiveId(v.id))} aria-pressed={v.id === active.id}>
            <CarArt vehicle={v} />
            <span>{v.nickname || v.model}</span>
          </button>
        ))}
        <button className="strip-add" onClick={() => setAdding(true)} aria-label="Add a car">
          <span><Plus size={18} /></span>
          Add
        </button>
      </nav>
      {adding && <VehicleForm onClose={() => setAdding(false)} />}
    </div>
  );
}
