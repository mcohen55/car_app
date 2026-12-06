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
  // The track covers up to 30,000 mi; anything farther waits until it's closer (unless nothing else is ahead).
  const near = groups.filter((g) => g.at.miles <= 30000);
  const ahead = (near.length ? near : groups.slice(0, 1)).slice(0, max - Math.min(overdue.length, 1));
  const far = ahead.length ? ahead[ahead.length - 1].at.miles : STEP;
  const span = Math.max(STEP, Math.ceil((far * 1.06) / STEP) * STEP);
  const pos = (m: number) => Math.min(100, Math.max(0, (m / span) * 100));
  const anySchedule = placed.some((p) => p.at.bySchedule);
  // One numbered mark per stop on the track, and the same number on its row below, so every name reads in full.
  const stops = [
    ...(overdue.length ? [{ key: 'overdue', cls: 'overdue', at: 0, name: overdue.length === 1 ? overdue[0].d.item.name : `${overdue.length} items`, more: 0, when: 'Overdue' }] : []),
    ...ahead.map(({ d, at, more }) => ({ key: String(d.item.id), cls: d.state === 'soon' ? 'soon' : '', at: at.miles, name: d.item.name, more, when: `in ${fmtMiles(at.miles)} mi` })),
  ];

  return (
    <Link to={to} className="ruler" aria-label="What's next for this car">
      <div className="ruler-head">
        <h3>What’s next</h3>
        <span className="faint small">{anySchedule ? 'From the factory schedule' : 'From your service history'}</span>
      </div>
      <div className="ruler-track" aria-hidden="true">
        <div className="ruler-line" />
        {Array.from({ length: span / STEP - 1 }, (_, i) => (
          <i key={i} className="ruler-tick" style={{ left: `${pos((i + 1) * STEP)}%` }} />
        ))}
        <i className="ruler-now" />
        {stops.map((s, i) => (
          <span key={s.key} className={`ruler-mark ${s.cls}`} style={{ left: `${pos(s.at)}%` }}>{i + 1}</span>
        ))}
        <span className="ruler-end ruler-start num">Now · {fmtMiles(vehicle.odometer)}</span>
        <span className="ruler-end ruler-stop num">+{fmtMiles(span)} mi</span>
      </div>
      <ol className="ruler-list">
        {stops.map((s, i) => (
          <li key={s.key} className={s.cls}>
            <span className="ruler-mark">{i + 1}</span>
            <b>{s.name}{s.more > 0 && <em> and {s.more} more</em>}</b>
            <span className="num">{s.when}</span>
          </li>
        ))}
      </ol>
    </Link>
  );
}
