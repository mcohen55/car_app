// Two-way sync between this device's database (Dexie) and the signed-in account (Supabase).
// Local first: the app always reads and writes locally, and this file copies changes both ways.
import type { Table, Transaction } from "dexie";
import { db, SYNC_KINDS, type SyncKind, type Synced } from "../db";
import { supabase } from "./supabase";

type Row = Record<string, unknown> & Synced & { id?: number };
interface RemoteRow {
  kind: SyncKind;
  uid: string;
  data: Record<string, unknown> | null;
  deleted: boolean;
  client_updated_at: string;
  server_updated_at: string;
}

const REMOTE = "__fromAccount";
// Changes that came from the account are not local edits.
const isRemote = (tx?: Transaction | null) =>
  !!(tx && (tx as unknown as Record<string, unknown>)[REMOTE]);
const now = () => new Date().toISOString();
const table = (k: SyncKind) => db.table(k) as Table<Row, number>;

// ---------- status, for the account menu ----------
export interface SyncStatus {
  phase: "off" | "idle" | "syncing" | "error" | "offline";
  lastSynced?: string;
  error?: string;
  pending: number;
}
let status: SyncStatus = { phase: "off", pending: 0 };
const listeners = new Set<() => void>();
const setStatus = (s: Partial<SyncStatus>) => {
  status = { ...status, ...s };
  listeners.forEach((l) => l());
};
export const syncStatus = {
  get: () => status,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

// ---------- hooks: stamp every local change ----------
let timer: ReturnType<typeof setTimeout> | undefined;
let enabled = false;
export function scheduleSync(delay = 1500) {
  if (!enabled) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

// Registered once the database is open, so the one-time upgrade of older data isn't seen as edits.
let hooked = false;
db.on("ready", () => {
  if (hooked) return;
  hooked = true;
  for (const kind of SYNC_KINDS) {
    const t = table(kind);
    t.hook("creating", function (_pk, obj, tx) {
      obj.uid ??= crypto.randomUUID();
      if (isRemote(tx)) return;
      obj.updatedAt ??= now();
      obj.dirty = 1;
      tx.on("complete", () => scheduleSync());
    });
    t.hook("updating", function (_mods, _pk, _obj, tx) {
      if (isRemote(tx)) return;
      tx.on("complete", () => scheduleSync());
      return { dirty: 1, updatedAt: now() };
    });
    t.hook("deleting", function (_pk, obj, tx) {
      if (isRemote(tx) || !obj?.uid) return;
      const uid = obj.uid;
      tx.on("complete", () => {
        void db.tombstones
          .put({ key: `${kind}:${uid}`, kind, uid, at: now() })
          .then(() => scheduleSync());
      });
    });
  }
});

// ---------- mapping between local rows and account rows ----------
async function uidOf(
  kind: "vehicles" | "manuals",
  id: unknown,
): Promise<string | undefined> {
  if (typeof id !== "number") return undefined;
  return (await table(kind).get(id))?.uid;
}
async function idOf(
  kind: "vehicles" | "manuals",
  uid: unknown,
): Promise<number | undefined> {
  if (typeof uid !== "string") return undefined;
  return (await table(kind).where("uid").equals(uid).first())?.id;
}

async function toRemote(row: Row): Promise<Record<string, unknown>> {
  const {
    id: _id,
    dirty: _d,
    uid: _u,
    updatedAt: _t,
    file: _f,
    vehicleId,
    manualId,
    ...rest
  } = row;
  const out: Record<string, unknown> = { ...rest };
  if (vehicleId !== undefined)
    out.vehicleUid = await uidOf("vehicles", vehicleId);
  if (manualId !== undefined) {
    const uid = await uidOf("manuals", manualId);
    if (uid) out.manualUid = uid; // else keep a pending manualUid from `rest`
  }
  return out;
}

async function fromRemote(data: Record<string, unknown>): Promise<Row | null> {
  const { vehicleUid, manualUid, ...rest } = data;
  const row: Row = { ...rest };
  if (vehicleUid !== undefined) {
    const id = await idOf("vehicles", vehicleUid);
    if (id === undefined) return null; // its car isn't here (yet)
    row.vehicleId = id;
  }
  if (manualUid !== undefined) {
    const id = await idOf("manuals", manualUid);
    if (id === undefined && data.page !== undefined) return null; // a page without its manual
    row.manualId = id;
    // A car can arrive before its manual (cars are applied first). Keep the link by uid so it is
    // restored once the manual arrives, and so this device never sends the car back without it.
    if (id === undefined && typeof manualUid === "string") row.manualUid = manualUid;
  }
  return row;
}

/** Point cars whose manual arrived after them back at it. Runs inside the pull's transaction. */
async function relinkManuals() {
  const waiting = (await table("vehicles").toArray()).filter(
    (v) => typeof v.manualUid === "string",
  );
  for (const v of waiting) {
    const id = await idOf("manuals", v.manualUid);
    if (id !== undefined)
      await table("vehicles").update(v.id!, { manualId: id, manualUid: undefined });
  }
}

// ---------- push ----------
async function push(userId: string) {
  for (const kind of SYNC_KINDS) {
    const rows = await table(kind).where("dirty").equals(1).toArray();
    for (let i = 0; i < rows.length; i += 300) {
      const chunk = rows.slice(i, i + 300);
      const payload = await Promise.all(
        chunk.map(async (r) => ({
          user_id: userId,
          kind,
          uid: r.uid!,
          data: await toRemote(r),
          deleted: false,
          client_updated_at: r.updatedAt ?? now(),
        })),
      );
      const { error } = await supabase
        .from("records")
        .upsert(payload, { onConflict: "user_id,kind,uid" });
      if (error) throw error;
      // Clear the marker unless the row changed again while it was being sent.
      await db.transaction("rw", table(kind), async (tx) => {
        (tx as unknown as Record<string, unknown>)[REMOTE] = true;
        for (const r of chunk) {
          const cur = await table(kind).get(r.id!);
          if (cur && cur.updatedAt === r.updatedAt)
            await table(kind).update(r.id!, { dirty: 0 });
        }
      });
    }
  }
  const dead = await db.tombstones.toArray();
  for (let i = 0; i < dead.length; i += 300) {
    const chunk = dead.slice(i, i + 300);
    const { error } = await supabase.from("records").upsert(
      chunk.map((d) => ({
        user_id: userId,
        kind: d.kind,
        uid: d.uid,
        data: null,
        deleted: true,
        client_updated_at: d.at,
      })),
      { onConflict: "user_id,kind,uid" },
    );
    if (error) throw error;
    await db.tombstones.bulkDelete(chunk.map((d) => d.key));
  }
}

// ---------- pull ----------
const ORDER: Record<SyncKind, number> = {
  vehicles: 0,
  manuals: 1,
  services: 2,
  fuel: 2,
  trips: 2,
  scans: 2,
  manualPages: 3,
  guides: 2,
  diagnoses: 2,
};

async function pull(userId: string): Promise<number> {
  const cursorKey = `pulledAt:${userId}`;
  const since = (await db.meta.get(cursorKey))?.value ?? "1970-01-01T00:00:00Z";
  const incoming: RemoteRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("records")
      .select("kind,uid,data,deleted,client_updated_at,server_updated_at")
      .gt("server_updated_at", since)
      .order("server_updated_at")
      .range(from, from + 999);
    if (error) throw error;
    incoming.push(...(data as RemoteRow[]));
    if (!data || data.length < 1000) break;
  }
  if (!incoming.length) return 0;
  incoming.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);

  let applied = 0;
  const kinds = [...new Set(incoming.map((r) => r.kind))];
  await db.transaction(
    "rw",
    [...kinds.map(table), table("vehicles"), table("manuals")],
    async (tx) => {
      (tx as unknown as Record<string, unknown>)[REMOTE] = true;
      for (const r of incoming) {
        const t = table(r.kind);
        const local = await t.where("uid").equals(r.uid).first();
        // A newer unsent local edit wins; it goes up on the next push.
        if (
          local?.dirty &&
          local.updatedAt &&
          local.updatedAt > r.client_updated_at
        )
          continue;
        if (r.deleted) {
          if (local) await t.delete(local.id!);
          applied++;
          continue;
        }
        const row = await fromRemote(r.data ?? {});
        if (!row) continue;
        const next: Row = {
          ...row,
          uid: r.uid,
          updatedAt: r.client_updated_at,
          dirty: 0,
        };
        if (local) {
          next.id = local.id;
          if (r.kind === "manuals" && local.file) next.file = local.file; // keep this device's PDF
        }
        await t.put(next);
        applied++;
      }
      await relinkManuals();
    },
  );
  const newest = incoming.reduce(
    (m, r) => (r.server_updated_at > m ? r.server_updated_at : m),
    since,
  );
  await db.meta.put({ key: cursorKey, value: newest });
  return applied;
}

// ---------- public API ----------
let running: Promise<void> | null = null;
let again = false;

export async function syncNow(): Promise<void> {
  if (!enabled) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setStatus({ phase: "offline" });
        return;
      }
      setStatus({ phase: "syncing" });
      try {
        await pull(userId);
        await push(userId);
        setStatus({
          phase: "idle",
          lastSynced: now(),
          error: undefined,
          pending: await pendingCount(),
        });
      } catch (e) {
        setStatus({
          phase: "error",
          error: e instanceof Error ? e.message : String(e),
          pending: await pendingCount(),
        });
      }
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function pendingCount() {
  let n = await db.tombstones.count();
  for (const k of SYNC_KINDS)
    n += await table(k).where("dirty").equals(1).count();
  return n;
}

/**
 * Start syncing for a signed-in person. If this device holds another person's data, it is cleared first;
 * data that was here before anyone signed in is adopted into the first account that signs in.
 */
export async function startSync(userId: string): Promise<void> {
  const owner = (await db.meta.get("owner"))?.value;
  if (owner && owner !== userId) await clearLocalData();
  await db.meta.put({ key: "owner", value: userId });
  enabled = true;
  await syncNow();
}

export function stopSync() {
  enabled = false;
  clearTimeout(timer);
  setStatus({ phase: "off" });
}

export async function clearLocalData() {
  await db.transaction(
    "rw",
    [...SYNC_KINDS.map(table), db.tombstones, db.meta],
    async (tx) => {
      (tx as unknown as Record<string, unknown>)[REMOTE] = true;
      for (const k of SYNC_KINDS) await table(k).clear();
      await db.tombstones.clear();
      await db.meta.clear();
    },
  );
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void syncNow());
  window.addEventListener("focus", () => void syncNow());
  setInterval(() => void syncNow(), 60_000);
}
