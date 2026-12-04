import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory stand-in for the Supabase "records" table, with the same last-edit-wins rule as the database trigger.
type Rec = { user_id: string; kind: string; uid: string; data: unknown; deleted: boolean; client_updated_at: string; server_updated_at: string };
const server = new Map<string, Rec>();
let clock = 0;
const stamp = () => new Date(Date.UTC(2030, 0, 1) + ++clock).toISOString();
vi.mock('./supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    from: () => ({
      upsert: async (rows: Rec[]) => {
        for (const r of rows) {
          const k = `${r.user_id}|${r.kind}|${r.uid}`;
          const old = server.get(k);
          if (old && r.client_updated_at < old.client_updated_at) continue;
          server.set(k, { ...r, server_updated_at: stamp() });
        }
        return { error: null };
      },
      select: () => {
        let since = '';
        const q = {
          gt: (_c: string, v: string) => ((since = v), q),
          order: () => q,
          range: async (a: number, b: number) => ({
            data: [...server.values()].filter((r) => r.server_updated_at > since).sort((x, y) => x.server_updated_at.localeCompare(y.server_updated_at)).slice(a, b + 1),
            error: null,
          }),
        };
        return q;
      },
    }),
  },
}));

const { db } = await import('../db');
const sync = await import('./sync');

const reset = async () => {
  await sync.clearLocalData();
};

describe('sync', () => {
  beforeEach(async () => {
    server.clear();
    sync.stopSync();
    await reset();
  });

  it('uploads local data, then restores it on a fresh device with links intact', async () => {
    const vid = (await db.vehicles.add({ nickname: 'CR-V', year: 2011, make: 'Honda', model: 'CR-V', odometer: 120000, odometerUpdatedAt: '', templateId: 'x', schedule: [], createdAt: '' } as never)) as number;
    await db.services.add({ vehicleId: vid, date: '2025-01-01', odometer: 110000, itemIds: ['oil'] } as never);
    await sync.startSync('u1');
    expect(server.size).toBe(2);
    expect((await db.services.toArray())[0].dirty).toBe(0);

    // "New device": wipe local, sync again.
    sync.stopSync();
    await reset();
    await sync.startSync('u1');
    const [v] = await db.vehicles.toArray();
    const [s] = await db.services.toArray();
    expect(v.odometer).toBe(120000);
    expect(s.vehicleId).toBe(v.id);
    expect(s.dirty).toBe(0);
  });

  it('sends deletes and applies edits from elsewhere', async () => {
    const vid = (await db.vehicles.add({ nickname: 'X', year: 2017, make: 'Ford', model: 'Explorer', odometer: 1, odometerUpdatedAt: '', templateId: 'x', schedule: [], createdAt: '' } as never)) as number;
    const sid = (await db.services.add({ vehicleId: vid, date: '2025-01-01', odometer: 1, itemIds: [] } as never)) as number;
    await sync.startSync('u1');
    await db.services.delete(sid);
    await new Promise((r) => setTimeout(r, 20));
    await sync.syncNow();
    expect([...server.values()].find((r) => r.kind === 'services')?.deleted).toBe(true);

    // Another device raised the odometer.
    const vrec = [...server.values()].find((r) => r.kind === 'vehicles')!;
    server.set(`u1|vehicles|${vrec.uid}`, { ...vrec, data: { ...(vrec.data as object), odometer: 5000 }, client_updated_at: '2099-01-01T00:00:00.000Z', server_updated_at: stamp() });
    await sync.syncNow();
    expect((await db.vehicles.get(vid))?.odometer).toBe(5000);
  });

  it('lets a newer edit from the account replace old local data', async () => {
    const vid = (await db.vehicles.add({ nickname: 'Y', year: 2011, make: 'Honda', model: 'CR-V', odometer: 0, odometerUpdatedAt: '', templateId: 'x', schedule: [], createdAt: '', updatedAt: '2000-01-01T00:00:00.000Z' } as never)) as number;
    // The account already has this car with real mileage entered later.
    const uid = (await db.vehicles.get(vid))!.uid!;
    server.set(`u1|vehicles|${uid}`, { user_id: 'u1', kind: 'vehicles', uid, data: { nickname: 'Y', year: 2011, make: 'Honda', model: 'CR-V', odometer: 150000 }, deleted: false, client_updated_at: '2026-12-04T00:00:00.000Z', server_updated_at: stamp() });
    await sync.startSync('u1');
    expect((await db.vehicles.get(vid))?.odometer).toBe(150000);
  });

  it('clears another person’s data before syncing a different account', async () => {
    await db.meta.put({ key: 'owner', value: 'someone-else' });
    await db.vehicles.add({ nickname: 'Z', year: 2020, make: 'A', model: 'B', odometer: 1, odometerUpdatedAt: '', templateId: 'x', schedule: [], createdAt: '' } as never);
    await sync.startSync('u1');
    expect(await db.vehicles.count()).toBe(0);
    expect(server.size).toBe(0);
  });
  it('brings a car’s manual and its searchable text to a new device, and keeps the link when the car is edited there', async () => {
    const vid = (await db.vehicles.add({ nickname: 'CR-V', year: 2011, make: 'Honda', model: 'CR-V', odometer: 1, odometerUpdatedAt: '', templateId: 'x', schedule: [], createdAt: '' } as never)) as number;
    const mid = (await db.manuals.add({ vehicleId: vid, name: 'crv.pdf', file: new Blob(['pdf']), pageCount: 2, addedAt: '', indexed: true } as never)) as number;
    await db.vehicles.update(vid, { manualId: mid });
    await db.manualPages.bulkAdd([{ manualId: mid, page: 1, text: 'brake caliper' }, { manualId: mid, page: 2, text: 'oil filter' }] as never);
    await sync.startSync('u1');

    // A new device: the car is applied before its manual exists there.
    sync.stopSync();
    await reset();
    await sync.startSync('u1');
    const [v] = await db.vehicles.toArray();
    const [m] = await db.manuals.toArray();
    expect(m.file).toBeUndefined();
    expect(v.manualId).toBe(m.id);
    expect(v.manualUid).toBeUndefined();
    expect(await db.manualPages.where('manualId').equals(m.id).count()).toBe(2);

    // Editing the car there must not erase the link in the account.
    await db.vehicles.update(v.id, { odometer: 2 });
    await new Promise((r) => setTimeout(r, 20));
    await sync.syncNow();
    const vrec = [...server.values()].find((r) => r.kind === 'vehicles')!;
    expect((vrec.data as { manualUid?: string }).manualUid).toBe(m.uid);
  });

  it('finds a car’s manual even when the car lost its link', async () => {
    const { manualForVehicle } = await import('./manual');
    const vid = (await db.vehicles.add({ nickname: 'A', year: 2011, make: 'Honda', model: 'CR-V', odometer: 1, odometerUpdatedAt: '', templateId: 'x', schedule: [], createdAt: '' } as never)) as number;
    await db.manuals.add({ vehicleId: vid, name: 'card.pdf', pageCount: 4, addedAt: '2026-01-02', indexed: true } as never);
    const big = (await db.manuals.add({ vehicleId: vid, name: 'wsm.pdf', pageCount: 2318, addedAt: '2026-01-01', indexed: true } as never)) as number;
    expect((await manualForVehicle({ id: vid }))?.id).toBe(big);
  });
});
