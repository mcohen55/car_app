import Dexie, { type EntityTable } from 'dexie';
import type { ScheduleItem } from './data/schedules';

export interface Vehicle {
  id: number;
  nickname: string;
  year: number;
  make: string;
  model: string;
  trim?: string;
  engine?: string;
  vin?: string;
  odometer: number;
  odometerUpdatedAt: string;
  inServiceDate?: string;
  templateId: string;
  schedule: ScheduleItem[];
  manualId?: number;
  createdAt: string;
}

export interface ServiceRecord {
  id: number;
  vehicleId: number;
  date: string;
  odometer: number;
  itemIds: string[];
  minderCode?: string;
  cost?: number;
  shop?: string;
  notes?: string;
}

export interface FuelLog {
  id: number;
  vehicleId: number;
  date: string;
  odometer: number;
  gallons: number;
  pricePerGallon?: number;
  full: boolean;
}

export interface Trip {
  id: number;
  vehicleId: number;
  startedAt: string;
  endedAt: string;
  miles: number;
  avgMpg?: number;
  maxRpm?: number;
}

export interface DtcScan {
  id: number;
  vehicleId: number;
  date: string;
  stored: string[];
  pending: string[];
  milOn?: boolean;
  cleared?: boolean;
}

export interface Manual {
  id: number;
  vehicleId?: number;
  name: string;
  file: Blob;
  pageCount: number;
  addedAt: string;
  indexed: boolean;
  /** Pages with real text. Near zero means a scanned (image-only) PDF. */
  textPages?: number;
}

export interface ManualPage {
  id?: number;
  manualId: number;
  page: number;
  text: string;
}

export const db = new Dexie('garage') as Dexie & {
  vehicles: EntityTable<Vehicle, 'id'>;
  services: EntityTable<ServiceRecord, 'id'>;
  fuel: EntityTable<FuelLog, 'id'>;
  trips: EntityTable<Trip, 'id'>;
  scans: EntityTable<DtcScan, 'id'>;
  manuals: EntityTable<Manual, 'id'>;
  manualPages: EntityTable<ManualPage, 'id'>;
};

db.version(1).stores({
  vehicles: '++id, createdAt',
  services: '++id, vehicleId, date, odometer',
  fuel: '++id, vehicleId, odometer',
  trips: '++id, vehicleId, startedAt',
  scans: '++id, vehicleId, date',
  manuals: '++id, vehicleId',
  manualPages: '++id, manualId, [manualId+page]',
});

export const today = () => new Date().toISOString().slice(0, 10);

/** Raise the odometer if a newer reading is higher (never lowers it). */
export async function bumpOdometer(vehicleId: number, miles: number) {
  const v = await db.vehicles.get(vehicleId);
  if (v && miles > v.odometer) {
    await db.vehicles.update(vehicleId, { odometer: Math.round(miles), odometerUpdatedAt: new Date().toISOString() });
  }
}
