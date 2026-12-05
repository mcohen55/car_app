// Freeze frame (OBD Mode 02): the snapshot of sensors the engine computer saved when a trouble code set.

import type { ObdTransport } from './elm327';
import { bytesToCode } from './dtc';
import { PID_BY_KEY, cleanLines, decodeFreeze, hexToBytes } from './pids';
import { toUsUnits } from '../carscanner';

export interface FreezeValue {
  label: string;
  unit: string;
  value: number;
}

export interface FreezeFrame {
  /** The code that caused the snapshot, when the car says. */
  code?: string;
  /** In US units. */
  values: FreezeValue[];
}

/** Sensors worth reading from a freeze frame, in the order shown. Keys from PID_BY_KEY. */
export const FREEZE_KEYS = ['speed', 'rpm', 'load', 'coolant', 'p06', 'p07', 'p08', 'p09', 'map', 'maf', 'throttle', 'intakeTemp', 'p0E', 'p0A', 'p23', 'p44', 'voltage', 'p46', 'oilTemp', 'fuelLevel', 'p1F', 'p33'];

/** Read "42 02 00 <code>": which code triggered the freeze frame. */
export function decodeFreezeCode(raw: string): string | undefined {
  for (const line of cleanLines(raw)) {
    const idx = line.indexOf('420200');
    if (idx === -1) continue;
    const [a, b] = hexToBytes(line.slice(idx + 6));
    if (b === undefined) continue;
    return bytesToCode(a, b) ?? undefined;
  }
  return undefined;
}

const round = (x: number) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10);

/** Ask the car for its freeze frame. `supported` = Mode 01 PIDs the car answers, to skip ones it can't have saved. */
export async function readFreezeFrame(t: ObdTransport, supported: Set<string>): Promise<FreezeFrame | null> {
  const code = decodeFreezeCode(await t.send('020200', 5000).catch(() => ''));
  const values: FreezeValue[] = [];
  for (const key of FREEZE_KEYS) {
    const def = PID_BY_KEY[key];
    if (!def || (supported.size && !supported.has(def.pid))) continue;
    const v = decodeFreeze(def, await t.send('02' + def.pid + '00', 3000).catch(() => ''));
    if (v == null || !Number.isFinite(v)) continue;
    const c = toUsUnits(def.unit);
    const y = c.f(v);
    if (y == null) continue;
    values.push({ label: def.label, unit: c.unit, value: round(y) });
  }
  // A car with no freeze frame answers nothing, or all zeros for speed and rpm.
  if (!values.length || values.every((x) => x.value === 0)) return null;
  return { code, values };
}

/** One line for an AI prompt or a note: "Freeze frame for P0301: Vehicle speed 42 mph, Engine RPM 1850 rpm, …". */
export function freezeText(f: FreezeFrame): string {
  return `Freeze frame${f.code ? ` for ${f.code}` : ''} (sensor values when the code set): ` + f.values.map((v) => `${v.label} ${v.value}${v.unit && v.unit !== 'count' ? ` ${v.unit}` : ''}`).join(', ');
}
