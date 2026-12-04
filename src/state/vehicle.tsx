import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Vehicle } from '../db';

interface VehicleApi {
  vehicles: Vehicle[] | undefined;
  active: Vehicle | undefined;
  setActiveId: (id: number) => void;
}

const Ctx = createContext<VehicleApi | null>(null);
const KEY = 'activeVehicleId';

const readKey = () => {
  try {
    return Number(localStorage.getItem(KEY)) || undefined;
  } catch {
    return undefined;
  }
};

export function VehicleProvider({ children }: { children: ReactNode }) {
  const vehicles = useLiveQuery(() => db.vehicles.orderBy('createdAt').toArray(), []);
  const [activeId, setActive] = useState<number | undefined>(readKey);

  useEffect(() => {
    if (vehicles && vehicles.length && !vehicles.some((v) => v.id === activeId)) setActive(vehicles[0].id);
  }, [vehicles, activeId]);

  const setActiveId = (id: number) => {
    setActive(id);
    try {
      localStorage.setItem(KEY, String(id));
    } catch {
      /* private mode */
    }
  };

  const active = vehicles?.find((v) => v.id === activeId) ?? vehicles?.[0];
  return <Ctx.Provider value={{ vehicles, active, setActiveId }}>{children}</Ctx.Provider>;
}

export function useVehicles() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useVehicles outside provider');
  return v;
}

export const vehicleTitle = (v: Pick<Vehicle, 'year' | 'make' | 'model'>) => `${v.year} ${v.make} ${v.model}`;
