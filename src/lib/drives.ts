import type { Trip } from '../db';
import { fmtDuration } from './carscanner';

export const driveWhen = (t: Trip, long = false) =>
  new Date(t.startedAt).toLocaleString('en-US', long ? { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const driveSummary = (t: Trip) =>
  [`${t.miles.toFixed(1)} mi`, t.durationSec ? fmtDuration(t.durationSec) : '', t.avgMpg ? `${Math.round(t.avgMpg * 10) / 10} mpg` : ''].filter(Boolean).join(' · ');

export interface MpgMonth {
  /** "2026-11" */
  key: string;
  label: string;
  mpg: number;
  miles: number;
}

export interface MpgHistory {
  months: MpgMonth[];
  /** Miles-weighted MPG over every drive with fuel data. */
  usual: number;
  /** Miles-weighted MPG over the latest drives (about the last 50 miles, at least 3 drives). */
  recent?: number;
  recentDrives: number;
  /** A drop worth mentioning, in plain English. */
  note?: string;
}

/** Fuel economy over time from saved drives. Short drives (under a mile) are left out: they swing too much. */
export function mpgHistory(trips: Trip[]): MpgHistory | undefined {
  const usable = trips.filter((t) => t.avgMpg && t.avgMpg > 1 && t.avgMpg < 99 && t.miles >= 1).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  if (usable.length < 2) return undefined;
  const gal = (t: Trip) => t.miles / t.avgMpg!;
  const byMonth = new Map<string, { miles: number; gal: number }>();
  for (const t of usable) {
    const k = t.startedAt.slice(0, 7);
    const m = byMonth.get(k) ?? { miles: 0, gal: 0 };
    m.miles += t.miles;
    m.gal += gal(t);
    byMonth.set(k, m);
  }
  const months = [...byMonth.entries()].slice(-12).map(([key, m]) => ({
    key,
    label: new Date(`${key}-15T12:00:00Z`).toLocaleString('en-US', { month: 'short', ...(key.slice(0, 4) !== new Date().toISOString().slice(0, 4) && { year: '2-digit' }) }),
    mpg: Math.round((m.miles / m.gal) * 10) / 10,
    miles: Math.round(m.miles),
  }));
  const sum = (ts: Trip[]) => ts.reduce((a, t) => ({ miles: a.miles + t.miles, gal: a.gal + gal(t) }), { miles: 0, gal: 0 });
  const all = sum(usable);
  const usual = Math.round((all.miles / all.gal) * 10) / 10;
  // Latest drives: walk back until ~50 miles and at least 3 drives, but keep some history before them.
  const latest: Trip[] = [];
  for (let i = usable.length - 1; i >= 0 && (latest.length < 3 || sum(latest).miles < 50); i--) latest.push(usable[i]);
  const older = usable.slice(0, usable.length - latest.length);
  let recent: number | undefined;
  let note: string | undefined;
  if (older.length >= 3) {
    const r = sum(latest);
    const o = sum(older);
    recent = Math.round((r.miles / r.gal) * 10) / 10;
    const before = o.miles / o.gal;
    const drop = 1 - recent / before;
    if (drop >= 0.15)
      note = `Your last ${latest.length} drives averaged ${recent} mpg, ${Math.round(drop * 100)}% below your usual ${Math.round(before * 10) / 10} mpg. Cold weather, short trips and idling explain some of this; if it lasts, low tire pressure, a dirty air filter or a dragging brake are common causes.`;
  }
  // With a recent figure shown beside it, "usual" means the drives before those.
  const usualShown = recent != null ? Math.round((sum(older).miles / sum(older).gal) * 10) / 10 : usual;
  return { months, usual: usualShown, recent, recentDrives: latest.length, note };
}
