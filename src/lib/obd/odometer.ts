// Reading the car's own odometer when the adapter connects.
//
// Two ways, tried in order:
// 1. Standard OBD-II odometer (Mode 01 PID A6). Required only on cars built from about 2019, so many older cars don't answer.
// 2. Ford's own odometer reading (Mode 22 DD01): 3 bytes, whole kilometres, kept by the engine computer and the
//    instrument cluster. Not every Ford answers, so the reading must also look sensible before it's used.
// Hondas of the CR-V's age have no known odometer request over the OBD port; for them the app keeps adding the
// distance it measures on each drive instead.
import type { ObdTransport } from './elm327';
import { cleanLines, hexToBytes } from './pids';

export const KM_PER_MILE = 1.609344;

export interface OdometerReading {
  miles: number;
  /** Where the reading came from, for the driver: "standard" = OBD-II, "ford" = Ford's own request. */
  source: 'standard' | 'ford';
}

/** Highest odometer the app believes, in miles. */
const MAX_MILES = 999_999;

/** Decode "41 A6 A B C D" (tenths of a kilometre). */
export function decodeStandardOdometer(raw: string): number | null {
  for (const line of cleanLines(raw)) {
    const idx = line.indexOf('41A6');
    if (idx === -1) continue;
    const b = hexToBytes(line.slice(idx + 4));
    if (b.length < 4) continue;
    const km = ((b[0] * 2 ** 24) + (b[1] << 16) + (b[2] << 8) + b[3]) / 10;
    return km > 0 ? km : null;
  }
  return null;
}

/** Decode Ford's "62 DD 01 A B C" (whole kilometres). */
export function decodeFordOdometer(raw: string): number | null {
  for (const line of cleanLines(raw)) {
    const idx = line.indexOf('62DD01');
    if (idx === -1) continue;
    const b = hexToBytes(line.slice(idx + 6));
    if (b.length < 3) continue;
    const km = (b[0] << 16) + (b[1] << 8) + b[2];
    return km > 0 ? km : null;
  }
  return null;
}

/**
 * Turn a reading in kilometres into miles, and check it against the mileage the app already has.
 * A reading far from what the driver entered is more likely a misread than the truth, so it's ignored.
 * Returns null when the reading should not be used.
 */
export function plausibleMiles(km: number, knownMiles: number): number | null {
  const miles = km / KM_PER_MILE;
  if (!(miles > 0) || miles > MAX_MILES) return null;
  if (knownMiles > 0) {
    // The car may be ahead of the app (drives not recorded), but rarely by much, and should never be far behind.
    if (miles < knownMiles - 2_000 || miles > knownMiles * 1.5 + 5_000) return null;
  }
  return Math.round(miles);
}

const FORD_HEADERS = ['7E0', '720'];

/** Ask the car for its odometer. Never throws; returns null when the car doesn't say. */
export async function readOdometer(t: ObdTransport, make: string, knownMiles: number, canBus: boolean): Promise<OdometerReading | null> {
  try {
    const km = decodeStandardOdometer(await t.send('01A6', 3000));
    const miles = km != null ? plausibleMiles(km, knownMiles) : null;
    if (miles != null) return { miles, source: 'standard' };
  } catch {
    /* not answered */
  }
  if (canBus && /^ford|^lincoln|^mercury/i.test(make)) {
    for (const header of FORD_HEADERS) {
      try {
        await t.send('ATSH' + header);
        const km = decodeFordOdometer(await t.send('22DD01', 3000));
        const miles = km != null ? plausibleMiles(km, knownMiles) : null;
        if (miles != null) return { miles, source: 'ford' };
      } catch {
        /* try the next computer */
      } finally {
        await t.send('ATSH7DF').catch(() => undefined);
      }
    }
  }
  return null;
}
