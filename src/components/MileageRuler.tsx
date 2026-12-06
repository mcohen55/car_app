import { Link } from 'react-router-dom';
import type { Vehicle } from '../db';
import type { DueStatus } from '../lib/maintenance';
import { fmtMiles } from './ui';

/** Where an item lands on the road ahead. Items with no history yet use the factory schedule's next milestone
 *  (an oil change "every 7,500 mi" is next due at the next multiple of 7,500), marked as "by schedule". */
export function nextDue(d: DueStatus, odometer: number): { miles: number; bySchedule: boolean } | undefined {
  if (d.milesLeft !== undefined) return { miles: d.milesLeft, bySchedule: false };
  const every = d.item.intervalMiles;
  if (d.state === 'unknown' && every) return { miles: Math.ceil((odometer + 1) / every) * every - odometer, bySchedule: true };
  return undefined;
}

const STEP = 5000;

/**
 * The signature view: upcoming service placed along the miles ahead, like marks on a ruler.
 * Overdue work sits at "now"; everything else at its distance.
 */
export function MileageRuler({ vehicle, due, max = 4, to = '/maintenance' }: { vehicle: Vehicle; due: DueStatus[]; max?: number; to?: string }) {
  const placed = due
    .map((d) => ({ d, at: nextDue(d, vehicle.odometer) }))
    .filter((x): x is { d: DueStatus; at: { miles: number; bySchedule: boolean } } => !!x.at)
    .sort((a, b) => a.at.miles - b.at.miles);
  if (!placed.length) return null;
  const overdue = placed.filter((p) => p.at.miles <= 0 || p.d.state === 'overdue');
  // Items due at the same mileage share one mark ("Engine oil & filter +2").
  const groups: { d: DueStatus; at: { miles: number; bySchedule: boolean }; more: number }[] = [];
  for (const p of placed.filter((x) => !overdue.includes(x))) {
    const g = groups.find((x) => Math.abs(x.at.miles - p.at.miles) < 250);
    if (g) g.more++;
    else groups.push({ ...p, more: 0 });
  }
  const ahead = groups.slice(0, max - Math.min(overdue.length, 1));
  const far = ahead.length ? ahead[ahead.length - 1].at.miles : STEP;
  const span = Math.min(30000, Math.max(STEP, Math.ceil((far * 1.12) / STEP) * STEP));
  const pos = (m: number) => Math.min(100, Math.max(0, (m / span) * 100));
  const anySchedule = placed.some((p) => p.at.bySchedule);

  return (
    <Link to={to} className="ruler" aria-label="What's next for this car">
      <div className="ruler-head">
        <h3>What’s next</h3>
        <span className="faint small">{anySchedule ? 'From the factory schedule' : 'From your service history'}</span>
      </div>
      <div className="ruler-track" role="list">
        <div className="ruler-line" />
        {Array.from({ length: span / STEP - 1 }, (_, i) => (
          <i key={i} className="ruler-tick" style={{ left: `${pos((i + 1) * STEP)}%` }} />
        ))}
        <span className="ruler-end ruler-start num">Now · {fmtMiles(vehicle.odometer)}</span>
        <span className="ruler-end ruler-stop num">+{fmtMiles(span)} mi</span>
        <i className="ruler-now" />
        {overdue.length > 0 && (
          <div role="listitem" className="ruler-pin overdue edge-l" style={{ left: '0%' }}>
            <i />
            <b>{overdue.length === 1 ? overdue[0].d.item.name : `${overdue.length} items`}</b>
            <span>Overdue</span>
          </div>
        )}
        {ahead.map(({ d, at, more }, i) => (
          <div
            role="listitem"
            key={d.item.id}
            className={`ruler-pin ${d.state === 'soon' ? 'soon' : ''} ${i % 2 === (overdue.length ? 0 : 1) ? 'low' : ''} ${pos(at.miles) > 84 ? 'edge-r' : pos(at.miles) < 12 ? 'edge-l' : ''}`}
            style={{ left: `${pos(at.miles)}%` }}
          >
            <i />
            <b>{d.item.name}{more > 0 && <em> +{more}</em>}</b>
            <span className="num">{fmtMiles(at.miles)} mi</span>
          </div>
        ))}
      </div>
    </Link>
  );
}
