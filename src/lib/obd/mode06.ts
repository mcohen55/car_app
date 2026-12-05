// OBD Mode 06 on CAN cars: the engine computer's own test results. Used here for misfire counts per cylinder,
// which the computer keeps even when the misfires are too few to set a code.

import type { ObdTransport } from './elm327';
import { cleanLines, hexToBytes } from './pids';

export interface CylinderMisfire {
  cylinder: number;
  /** Misfires counted in the current or last drive (test ID 0C). */
  recent: number | null;
  /** Running average over the last 10 drives (test ID 0B). */
  average: number | null;
}

export interface MisfireVerdict {
  level: 'ok' | 'warn' | 'bad';
  title: string;
  detail: string;
}

/** Response bytes after "46", with multi-frame headers removed. */
function payload(raw: string, mid: string): number[] {
  const lines = cleanLines(raw);
  const joined = lines.length > 1 && /^[0-9A-F]{3}$/.test(lines[0]) ? lines.slice(1).join('') : lines.join('');
  const idx = joined.indexOf('46' + mid);
  return idx === -1 ? [] : hexToBytes(joined.slice(idx + 2));
}

/** Which monitor IDs in A1..C0 the car supports, from "46 A0 xx xx xx xx". */
export function parseMidSupport(raw: string): Set<number> {
  const b = payload(raw, 'A0');
  const out = new Set<number>();
  if (b.length < 5) return out;
  const bits = ((b[1] << 24) | (b[2] << 16) | (b[3] << 8) | b[4]) >>> 0;
  for (let i = 0; i < 32; i++) if (bits & (1 << (31 - i))) out.add(0xa1 + i);
  return out;
}

/** Parse one cylinder's misfire results: records of MID, TID, unit, value(2), min(2), max(2). */
export function parseMisfire(raw: string, mid: number): { recent: number | null; average: number | null } {
  const hex = mid.toString(16).toUpperCase();
  const b = payload(raw, hex);
  let recent: number | null = null;
  let average: number | null = null;
  for (let i = 0; i + 8 < b.length; i += 9) {
    if (b[i] !== mid) continue;
    const value = b[i + 3] * 256 + b[i + 4];
    if (b[i + 1] === 0x0c) recent = value;
    if (b[i + 1] === 0x0b) average = value;
  }
  return { recent, average };
}

/** Read misfire counts for every cylinder the car reports. Empty when the car doesn't support it. */
export async function readMisfires(t: ObdTransport): Promise<CylinderMisfire[]> {
  const sup = parseMidSupport(await t.send('06A0', 5000).catch(() => ''));
  const out: CylinderMisfire[] = [];
  for (let mid = 0xa2; mid <= 0xad; mid++) {
    if (!sup.has(mid)) continue;
    const r = parseMisfire(await t.send('06' + mid.toString(16).toUpperCase(), 5000).catch(() => ''), mid);
    if (r.recent == null && r.average == null) continue;
    out.push({ cylinder: mid - 0xa1, ...r });
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
};

/** Plain-English read of the counts: one cylinder standing out points at its plug, coil or injector. */
export function misfireVerdict(cyls: CylinderMisfire[]): MisfireVerdict {
  const score = (c: CylinderMisfire) => Math.max(c.recent ?? 0, c.average ?? 0);
  const scores = cyls.map(score);
  const worst = cyls.reduce((a, c) => (score(c) > score(a) ? c : a), cyls[0]);
  const top = score(worst);
  const rest = median(cyls.filter((c) => c !== worst).map(score));
  if (top < 5) return { level: 'ok', title: 'No misfires to speak of', detail: `Every cylinder is at ${top === 0 ? 'zero' : 'a handful or fewer'}. A few now and then is normal.` };
  const stands = top >= Math.max(10, rest * 3);
  const many = scores.filter((x) => x >= 10).length;
  if (stands && many <= 1)
    return {
      level: top >= 50 ? 'bad' : 'warn',
      title: `Cylinder ${worst.cylinder} is misfiring`,
      detail: `It shows ${top} misfires while the others are near ${rest}. When one cylinder stands out, its spark plug or ignition coil is the usual cause (an injector less often). Swapping its coil with a neighbor's and checking again shows whether the coil is at fault.`,
    };
  return {
    level: top >= 50 ? 'bad' : 'warn',
    title: 'Misfires on several cylinders',
    detail: 'When misfires spread across cylinders, the cause is usually shared: worn spark plugs, a vacuum leak, low fuel pressure or carbon build-up on direct-injection engines.',
  };
}
