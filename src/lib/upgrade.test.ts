import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';

it('gives existing data stable ids when the app updates, without marking it as a new edit', async () => {
  const old = new Dexie('garage');
  old.version(1).stores({
    vehicles: '++id, createdAt',
    services: '++id, vehicleId, date, odometer',
    fuel: '++id, vehicleId, odometer',
    trips: '++id, vehicleId, startedAt',
    scans: '++id, vehicleId, date',
    manuals: '++id, vehicleId',
    manualPages: '++id, manualId, [manualId+page]',
  });
  const vid = await old.table('vehicles').add({ nickname: 'Explorer', year: 2017, make: 'Ford', model: 'Explorer', odometer: 132417, odometerUpdatedAt: '2026-07-24T12:00:00.000Z', createdAt: '2026-12-04T19:00:00.000Z' });
  await old.table('services').bulkAdd([
    { vehicleId: vid, date: '2024-01-01', odometer: 100000, itemIds: ['oil'] },
    { vehicleId: vid, date: '2024-01-01', odometer: 100000, itemIds: ['rotate'] }, // same day and mileage
  ]);
  old.close();

  const { db, naturalUid, naturalKey, OLD_STAMP } = await import('../db');
  await import('./sync'); // hooks registered, as in the app
  const [v] = await db.vehicles.toArray();
  expect(v.uid).toBe(naturalUid('vehicles', naturalKey('vehicles', v as never)));
  expect(v.updatedAt).toBe('2026-07-24T12:00:00.000Z');
  expect(v.dirty).toBe(1);
  const s = await db.services.toArray();
  expect(new Set(s.map((r) => r.uid)).size).toBe(2);
  expect(s.every((r) => r.updatedAt === OLD_STAMP && r.dirty === 1)).toBe(true);
});
