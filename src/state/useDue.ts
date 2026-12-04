import { useLiveQuery } from 'dexie-react-hooks';
import { db, isDone, type Vehicle } from '../db';
import { computeDue, sortByUrgency } from '../lib/maintenance';

const forVehicle = (vehicleId?: number) =>
  vehicleId ? db.services.where('vehicleId').equals(vehicleId).reverse().sortBy('date') : Promise.resolve([]);

/** Work that was done, newest first. */
export function useServices(vehicleId?: number) {
  return useLiveQuery(async () => (await forVehicle(vehicleId)).filter(isDone), [vehicleId]);
}

/** Saved estimates (quotes for work not done yet), newest first. */
export function useEstimates(vehicleId?: number) {
  return useLiveQuery(async () => (await forVehicle(vehicleId)).filter((s) => !isDone(s)), [vehicleId]);
}

export function useDueList(vehicle?: Vehicle) {
  const services = useServices(vehicle?.id);
  if (!vehicle || !services) return undefined;
  return sortByUrgency(vehicle.schedule.map((item) => computeDue(item, services, vehicle)));
}
