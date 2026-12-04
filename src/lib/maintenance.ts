import type { ScheduleItem } from '../data/schedules';

export interface ServiceRecordLike {
  itemIds: string[];
  date: string; // ISO yyyy-mm-dd
  odometer: number;
}

export type DueState = 'overdue' | 'soon' | 'ok' | 'unknown';

export interface DueStatus {
  item: ScheduleItem;
  state: DueState;
  last?: ServiceRecordLike;
  dueAtMiles?: number;
  dueOn?: string;
  milesLeft?: number;
  daysLeft?: number;
  /** 0..1, how much of the interval has been used. */
  progress?: number;
}

const SOON_MILES = 1000;
const SOON_DAYS = 30;
const DAY = 86_400_000;

export function addMonths(iso: string, months: number): string {
  const d = new Date(iso + 'T00:00:00');
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0); // clamp Jan 31 + 1 month -> Feb 28
  return d.toISOString().slice(0, 10);
}

const daysBetween = (fromIso: string, toIso: string) =>
  Math.round((new Date(toIso + 'T00:00:00').getTime() - new Date(fromIso + 'T00:00:00').getTime()) / DAY);

export function lastServiceFor(itemId: string, records: ServiceRecordLike[]): ServiceRecordLike | undefined {
  return records
    .filter((r) => r.itemIds.includes(itemId))
    .sort((a, b) => b.odometer - a.odometer || b.date.localeCompare(a.date))[0];
}

export function computeDue(
  item: ScheduleItem,
  records: ServiceRecordLike[],
  vehicle: { odometer: number; inServiceDate?: string },
  today: string = new Date().toISOString().slice(0, 10),
): DueStatus {
  const last = lastServiceFor(item.id, records);

  let dueAtMiles: number | undefined;
  let dueOn: string | undefined;
  let spanMiles: number | undefined;
  let spanDays: number | undefined;

  if (last) {
    if (item.intervalMiles) {
      dueAtMiles = last.odometer + item.intervalMiles;
      spanMiles = item.intervalMiles;
    }
    if (item.intervalMonths) {
      dueOn = addMonths(last.date, item.intervalMonths);
      spanDays = daysBetween(last.date, dueOn);
    }
  } else if (item.firstAtMiles || item.firstAtMonths) {
    // Items with a first service milestone can be computed from zero without history.
    if (item.firstAtMiles) {
      dueAtMiles = item.firstAtMiles;
      spanMiles = item.firstAtMiles;
    }
    if (item.firstAtMonths && vehicle.inServiceDate) {
      dueOn = addMonths(vehicle.inServiceDate, item.firstAtMonths);
      spanDays = daysBetween(vehicle.inServiceDate, dueOn);
    }
  } else {
    return { item, state: 'unknown' };
  }

  const milesLeft = dueAtMiles !== undefined ? dueAtMiles - vehicle.odometer : undefined;
  const daysLeft = dueOn !== undefined ? daysBetween(today, dueOn) : undefined;

  const overdue = (milesLeft !== undefined && milesLeft <= 0) || (daysLeft !== undefined && daysLeft <= 0);
  const soon =
    (milesLeft !== undefined && milesLeft <= Math.max(SOON_MILES, (spanMiles ?? 0) * 0.1)) ||
    (daysLeft !== undefined && daysLeft <= SOON_DAYS);

  const progressParts: number[] = [];
  if (milesLeft !== undefined && spanMiles) progressParts.push(1 - milesLeft / spanMiles);
  if (daysLeft !== undefined && spanDays) progressParts.push(1 - daysLeft / spanDays);
  const progress = progressParts.length ? Math.min(1, Math.max(0, Math.max(...progressParts))) : undefined;

  return {
    item,
    state: overdue ? 'overdue' : soon ? 'soon' : 'ok',
    last,
    dueAtMiles,
    dueOn,
    milesLeft,
    daysLeft,
    progress,
  };
}

const ORDER: Record<DueState, number> = { overdue: 0, soon: 1, unknown: 2, ok: 3 };

export function sortByUrgency(list: DueStatus[]): DueStatus[] {
  return [...list].sort((a, b) => {
    if (ORDER[a.state] !== ORDER[b.state]) return ORDER[a.state] - ORDER[b.state];
    return (a.progress !== undefined ? -a.progress : 0) - (b.progress !== undefined ? -b.progress : 0);
  });
}

/** Miles per gallon between consecutive full fill-ups. */
export function fuelEconomy(fills: { odometer: number; gallons: number; full: boolean }[]): {
  odometer: number;
  mpg: number;
}[] {
  const sorted = [...fills].sort((a, b) => a.odometer - b.odometer);
  const out: { odometer: number; mpg: number }[] = [];
  let lastFull: number | undefined;
  let gallonsSince = 0;
  for (const f of sorted) {
    if (lastFull === undefined) {
      if (f.full) lastFull = f.odometer;
      continue;
    }
    gallonsSince += f.gallons;
    if (f.full) {
      const miles = f.odometer - lastFull;
      if (miles > 0 && gallonsSince > 0) out.push({ odometer: f.odometer, mpg: miles / gallonsSince });
      lastFull = f.odometer;
      gallonsSince = 0;
    }
  }
  return out;
}
