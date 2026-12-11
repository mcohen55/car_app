import Dexie, { type EntityTable } from 'dexie';
import type { ScheduleItem } from './data/schedules';

/** Fields every synced row carries. Filled in automatically by the hooks in lib/sync.ts. */
export interface Synced {
  /** Same on every device; the local numeric id is not. */
  uid?: string;
  updatedAt?: string;
  /** 1 while a local change hasn't reached the account yet. */
  dirty?: 0 | 1;
}

export interface Vehicle extends Synced {
  id: number;
  nickname: string;
  year: number;
  make: string;
  model: string;
  trim?: string;
  engine?: string;
  /** Paint color name, e.g. "Blue Jeans". Used to draw the car. */
  paint?: string;
  /** The owner's own picture of the car (data URL, background trimmed). Shown instead of the drawing. */
  picture?: string;
  vin?: string;
  odometer: number;
  odometerUpdatedAt: string;
  inServiceDate?: string;
  templateId: string;
  schedule: ScheduleItem[];
  manualId?: number;
  /** Set only while the car's manual hasn't reached this device yet (see lib/sync.ts). */
  manualUid?: string;
  /** Warning limits while driving (see lib/obd/alerts.ts). Missing = the defaults. */
  alerts?: Partial<import('./lib/obd/alerts').AlertSettings>;
  /** Sensor keys for the small gauges on the Drive screen, in order. Missing = the defaults. */
  tiles?: string[];
  createdAt: string;
}

/** One line of a scanned bill or estimate. */
export interface LineItem {
  description: string;
  category: 'part' | 'labor' | 'fluid' | 'fee' | 'tax' | 'discount' | 'other';
  partNumber?: string;
  quantity?: number;
  amount?: number;
}

export interface ServiceRecord extends Synced {
  id: number;
  vehicleId: number;
  date: string;
  /** 0 when unknown (estimates often have no mileage). */
  odometer: number;
  itemIds: string[];
  minderCode?: string;
  cost?: number;
  shop?: string;
  notes?: string;
  /** 'estimate' = a saved quote for work not done yet. Missing = work that was done. */
  status?: 'estimate';
  /** Plain-English one-liner, shown when the work isn't on the schedule. */
  summary?: string;
  lineItems?: LineItem[];
  documentNumber?: string;
  /** How the record was entered. */
  source?: 'scan';
}

/** Done work only; saved estimates are kept in the same table but never count as maintenance. */
export const isDone = (s: ServiceRecord) => s.status !== 'estimate';

export interface FuelLog extends Synced {
  id: number;
  vehicleId: number;
  date: string;
  odometer: number;
  gallons: number;
  pricePerGallon?: number;
  full: boolean;
}

export interface Trip extends Synced {
  id: number;
  vehicleId: number;
  startedAt: string;
  endedAt: string;
  miles: number;
  avgMpg?: number;
  maxRpm?: number;
  /** Set for drives imported from the Car Scanner app. Live drives recorded here leave it out. */
  source?: 'carscanner';
  fileName?: string;
  durationSec?: number;
  avgMph?: number;
  maxMph?: number;
  idleSec?: number;
  maxCoolantF?: number;
  /** Every sensor in the recording, resampled to at most a few hundred points (see lib/carscanner.ts). */
  recording?: import('./lib/carscanner').TripRecording;
}

export interface DtcScan extends Synced {
  id: number;
  vehicleId: number;
  date: string;
  stored: string[];
  pending: string[];
  /** Permanent codes (OBD Mode 0A). Missing on scans from before the app read them. */
  permanent?: string[];
  /** Codes from the car's other computers (brakes, airbags, body…), when the app knows how to ask this car. */
  moduleScan?: import('./lib/obd/modules').ModuleScan;
  milOn?: boolean;
  cleared?: boolean;
  /** Set for code reports imported from the Car Scanner app. */
  source?: 'carscanner';
  /** Car Scanner's own wording, status and module for each code. */
  details?: import('./lib/carscanner').ScanCode[];
  /** Computers in the car that answered, including ones with no codes. */
  modules?: string[];
  /** What the car's sensors read when the code set (read live, not from Car Scanner). */
  freezeFrame?: import('./lib/obd/freeze').FreezeFrame;
  /** Misfire counts per cylinder (OBD Mode 06), when the car reports them. */
  misfires?: import('./lib/obd/mode06').CylinderMisfire[];
}

export interface Manual extends Synced {
  id: number;
  vehicleId?: number;
  name: string;
  /** Only on the device the PDF was added on. Other devices get the searchable text. */
  file?: Blob;
  pageCount: number;
  addedAt: string;
  indexed: boolean;
  /** Pages with real text. Near zero means a scanned (image-only) PDF. */
  textPages?: number;
}

export interface ManualPage extends Synced {
  id?: number;
  manualId: number;
  page: number;
  text: string;
}

/** A symptom check: what the owner noticed, their answers, and the ranked likely causes. */
export interface SavedDiagnosis extends Synced {
  id: number;
  vehicleId: number;
  symptom: string;
  answers: { question: string; answer: string }[];
  diagnosis: import('./lib/diagnose').Diagnosis;
  usage?: import('./lib/diagnose').DiagnoseUsage;
  createdAt: string;
}

export interface SavedGuide extends Synced {
  id: number;
  vehicleId: number;
  /** See topicKey() in lib/guide.ts. */
  topicKey: string;
  topic: import('./lib/guide').GuideTopic;
  guide: import('./lib/guide').Guide;
  usage?: import('./lib/guide').GuideUsage;
  /** Manual pages that were sent, so citations can open them. */
  manualPages: number[];
  /** Which manual (by uid) each of those pages came from. */
  manualFor?: Record<number, string>;
  createdAt: string;
  /** Indexes of steps ticked off. */
  done: number[];
}

export const db = new Dexie('garage') as Dexie & {
  vehicles: EntityTable<Vehicle, 'id'>;
  services: EntityTable<ServiceRecord, 'id'>;
  fuel: EntityTable<FuelLog, 'id'>;
  trips: EntityTable<Trip, 'id'>;
  scans: EntityTable<DtcScan, 'id'>;
  manuals: EntityTable<Manual, 'id'>;
  manualPages: EntityTable<ManualPage, 'id'>;
  guides: EntityTable<SavedGuide, 'id'>;
  diagnoses: EntityTable<SavedDiagnosis, 'id'>;
  tombstones: EntityTable<Tombstone, 'key'>;
  meta: EntityTable<{ key: string; value: string }, 'key'>;
};

/** A local delete waiting to be sent to the account. */
export interface Tombstone {
  key: string;
  kind: SyncKind;
  uid: string;
  at: string;
}

export const SYNC_KINDS = ['vehicles', 'manuals', 'services', 'fuel', 'trips', 'scans', 'manualPages', 'guides', 'diagnoses'] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

/** A stable id from a row's natural key, so the same car or record added on two devices before sync merges into one. */
export function naturalUid(kind: SyncKind, key: string): string {
  let h1 = 0x811c9dc5, h2 = 0x1b873593;
  const str = `${kind}|${key.toLowerCase()}`;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822507);
  }
  return `n-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/** Natural key per kind, given the parent's uid where the row belongs to a car or manual. */
export function naturalKey(kind: SyncKind, row: Record<string, unknown>, parentUid = ''): string {
  switch (kind) {
    case 'vehicles':
      return `${row.year}|${row.make}|${row.model}|${row.nickname ?? ''}`;
    case 'services':
    case 'fuel':
      return `${parentUid}|${row.date}|${row.odometer}`;
    case 'trips':
      return `${parentUid}|${row.startedAt}`;
    case 'scans':
      return `${parentUid}|${row.date}`;
    case 'manuals':
      return `${row.name}|${row.pageCount}`;
    case 'manualPages':
      return `${parentUid}|${row.page}`;
    case 'guides':
      return `${parentUid}|${row.topicKey}`;
    case 'diagnoses':
      return `${parentUid}|${row.createdAt}`;
  }
}

/** Timestamp for history that predates sync, so any real edit made since wins. */
export const OLD_STAMP = '2000-01-01T00:00:00.000Z';

db.version(1).stores({
  vehicles: '++id, createdAt',
  services: '++id, vehicleId, date, odometer',
  fuel: '++id, vehicleId, odometer',
  trips: '++id, vehicleId, startedAt',
  scans: '++id, vehicleId, date',
  manuals: '++id, vehicleId',
  manualPages: '++id, manualId, [manualId+page]',
});

db.version(2)
  .stores({
    vehicles: '++id, createdAt, uid, dirty',
    services: '++id, vehicleId, date, odometer, uid, dirty',
    fuel: '++id, vehicleId, odometer, uid, dirty',
    trips: '++id, vehicleId, startedAt, uid, dirty',
    scans: '++id, vehicleId, date, uid, dirty',
    manuals: '++id, vehicleId, uid, dirty',
    manualPages: '++id, manualId, [manualId+page], uid, dirty',
    tombstones: 'key',
    meta: 'key',
  })
  .upgrade(async (tx) => {
    const seen = new Set<string>();
    const unique = (uid: string, id: number) => {
      const u = seen.has(uid) ? `${uid}-${id}` : uid;
      seen.add(u);
      return u;
    };
    // Give rows from before sync a stable id so copies of the same data on two devices merge.
    const vUid = new Map<number, string>();
    await tx.table('vehicles').toCollection().modify((v: Vehicle) => {
      v.uid = unique(naturalUid('vehicles', naturalKey('vehicles', v as never)), v.id);
      v.updatedAt = v.odometerUpdatedAt || v.createdAt || OLD_STAMP;
      v.dirty = 1;
      vUid.set(v.id, v.uid);
    });
    const mUid = new Map<number, string>();
    await tx.table('manuals').toCollection().modify((m: Manual) => {
      m.uid = unique(naturalUid('manuals', naturalKey('manuals', m as never)), m.id);
      m.updatedAt = m.addedAt || OLD_STAMP;
      m.dirty = 1;
      mUid.set(m.id, m.uid);
    });
    for (const kind of ['services', 'fuel', 'trips', 'scans'] as const)
      await tx.table(kind).toCollection().modify((r: Record<string, unknown> & Synced) => {
        r.uid = unique(naturalUid(kind, naturalKey(kind, r, vUid.get(r.vehicleId as number))), r.id as number);
        r.updatedAt = OLD_STAMP;
        r.dirty = 1;
      });
    await tx.table('manualPages').toCollection().modify((r: ManualPage) => {
      r.uid = unique(naturalUid('manualPages', naturalKey('manualPages', r as never, mUid.get(r.manualId))), r.id!);
      r.updatedAt = OLD_STAMP;
      r.dirty = 1;
    });
  });

db.version(3).stores({ guides: '++id, vehicleId, topicKey, createdAt, uid, dirty' });
db.version(4).stores({ diagnoses: '++id, vehicleId, createdAt, uid, dirty' });

export const today = () => new Date().toISOString().slice(0, 10);

/** Raise the odometer if a newer reading is higher (never lowers it). */
export async function bumpOdometer(vehicleId: number, miles: number) {
  const v = await db.vehicles.get(vehicleId);
  if (v && miles > v.odometer) {
    await db.vehicles.update(vehicleId, { odometer: Math.round(miles), odometerUpdatedAt: new Date().toISOString() });
  }
}

/**
 * Set the odometer from the car's own reading. The car is the truth, so this may also lower a mileage that was
 * typed in too high (readOdometer has already checked the reading is close to what the app had).
 */
export async function setOdometerFromCar(vehicleId: number, miles: number) {
  const v = await db.vehicles.get(vehicleId);
  if (v && Math.round(miles) !== v.odometer) {
    await db.vehicles.update(vehicleId, { odometer: Math.round(miles), odometerUpdatedAt: new Date().toISOString() });
  }
}
