import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Vehicle } from '../db';
import { computeDue, sortByUrgency } from '../lib/maintenance';

export function useServices(vehicleId?: number) {
  return useLiveQuery(
    () => (vehicleId ? db.services.where('vehicleId').equals(vehicleId).reverse().sortBy('date') : []),
    [vehicleId],
  );
}

export function useDueList(vehicle?: Vehicle) {
  const services = useServices(vehicle?.id);
  if (!vehicle || !services) return undefined;
  return sortByUrgency(vehicle.schedule.map((item) => computeDue(item, services, vehicle)));
}
