// Michael's own vehicles, loaded the first time the app opens with an empty garage.
// Remove this file (and its call in state/vehicle.tsx) if the app is ever offered to other people.
import { db, type Vehicle } from '../../db';
import { templateFor } from '../schedules';
import { rowsFromCsv } from '../../lib/importer';
import explorerHistory from './explorer-service-history.csv?raw';

const SEEDED_KEY = 'garageSeeded';

export async function seedIfEmpty(): Promise<number | undefined> {
  try {
    if (localStorage.getItem(SEEDED_KEY)) return undefined;
  } catch {
    /* storage blocked: still seed once per empty database */
  }
  if ((await db.vehicles.count()) > 0) return undefined;

  const now = new Date().toISOString();
  const make = (v: Omit<Vehicle, 'id' | 'templateId' | 'schedule' | 'createdAt' | 'odometerUpdatedAt'>, odoDate: string) => {
    const t = templateFor(v);
    return { ...v, templateId: t.id, schedule: t.items, createdAt: now, odometerUpdatedAt: odoDate } as Vehicle;
  };

  let explorerId: number | undefined;
  await db.transaction('rw', db.vehicles, db.services, async () => {
    explorerId = (await db.vehicles.add(
      make({ nickname: 'Explorer', year: 2017, make: 'Ford', model: 'Explorer', trim: 'Platinum', engine: '3.5L EcoBoost V6', odometer: 132417 }, '2026-07-24T12:00:00.000Z'),
    )) as number;
    const ford = templateFor({ make: 'Ford', model: 'Explorer', year: 2017 }).items;
    const rows = rowsFromCsv(explorerHistory, ford).filter((r) => !r.problems.length);
    await db.services.bulkAdd(rows.map(({ problems: _p, ...r }) => ({ ...r, vehicleId: explorerId! })) as never);
    await db.vehicles.add(make({ nickname: 'CR-V', year: 2011, make: 'Honda', model: 'CR-V', engine: '2.4L I4', odometer: 0 }, now));
  });
  try {
    localStorage.setItem(SEEDED_KEY, now);
  } catch {
    /* ignore */
  }
  return explorerId;
}
