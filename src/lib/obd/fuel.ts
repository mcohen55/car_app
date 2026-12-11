// How much fuel the engine is using right now, from whichever sensors this car sends.
// Many cars send air flow (MAF) or fuel rate, but some don't (the 2017 Explorer's 3.5 EcoBoost sends neither),
// so the app falls back to estimating air flow from the engine's own load figure, or from manifold pressure.

import { kmhToMph } from './pids';

export type FuelSource = 'rate' | 'maf' | 'load' | 'map';

export interface FuelPlan {
  source: FuelSource;
  /** Sensor keys (see PID_BY_KEY) to read on every loop for this source. */
  keys: string[];
  /** True when the figure is worked out from other sensors, not measured. */
  estimated: boolean;
  /** Engine size in litres, needed by the estimates. */
  liters?: number;
}

/** Grams of gasoline per US gallon (6.17 lb). */
const GRAMS_PER_GALLON = 2798;
/** Air-to-fuel ratio for gasoline. */
const STOICH = 14.7;
/** Air density at standard conditions, g/L. Absolute engine load is measured against it (SAE J1979). */
const AIR_STP = 1.184;
/** How well a typical engine fills its cylinders at part throttle. */
const VE = 0.85;
const LITERS_PER_GALLON = 3.78541;

/** Engine size from the vehicle's engine text, e.g. "3.5L EcoBoost V6" → 3.5. */
export function engineLiters(engine?: string): number | undefined {
  const m = engine?.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:l\b|liter|litre)/i);
  const n = m ? Number(m[1]) : NaN;
  return n > 0.5 && n < 10 ? n : undefined;
}

/** Choose the best fuel source from the PIDs the car says it supports (two-character hex). */
export function fuelPlan(supported: Set<string>, liters?: number): FuelPlan | null {
  if (supported.has('5E')) return { source: 'rate', keys: ['p5E'], estimated: false };
  if (supported.has('10')) return { source: 'maf', keys: ['maf'], estimated: false };
  if (!liters || !supported.has('0C')) return null;
  if (supported.has('43')) return { source: 'load', keys: ['p43'], estimated: true, liters };
  if (supported.has('0B')) return { source: 'map', keys: ['map', ...(supported.has('0F') ? ['intakeTemp'] : [])], estimated: true, liters };
  return null;
}

type Readings = Record<string, number | null | undefined>;

/** Air going into the engine, g/s, or null when the readings aren't in yet. */
function airGs(plan: FuelPlan, v: Readings): number | null {
  if (plan.source === 'maf') return v.maf ?? null;
  const rpm = v.rpm;
  if (rpm == null || !plan.liters) return null;
  const strokesPerSec = rpm / 120; // each cylinder breathes every other turn
  if (plan.source === 'load') {
    const load = v.p43;
    return load == null ? null : (load / 100) * AIR_STP * plan.liters * strokesPerSec;
  }
  const kpa = v.map;
  if (kpa == null) return null;
  const kelvin = (v.intakeTemp ?? 20) + 273.15;
  const density = (kpa * 1000) / (287.05 * kelvin); // kg/m³ = g/L
  return density * plan.liters * VE * strokesPerSec;
}

/** Fuel used right now, in US gallons per hour. Null when unknown, or when the engine is off. */
export function gallonsPerHour(plan: FuelPlan | null, v: Readings): number | null {
  if (!plan) return null;
  if (plan.source === 'rate') {
    const lph = v.p5E;
    return lph == null || lph <= 0.05 ? null : lph / LITERS_PER_GALLON;
  }
  const air = airGs(plan, v);
  if (air == null || air <= 0.5) return null;
  return (air * 3600) / (STOICH * GRAMS_PER_GALLON);
}

/** Miles per gallon right now. 0 when stopped (fuel is being used, no distance). */
export function mpgNow(speedKmh: number | null | undefined, gph: number | null): number | null {
  if (gph == null || speedKmh == null) return null;
  if (speedKmh < 1) return 0;
  return Math.min(kmhToMph(speedKmh) / gph, 99);
}
