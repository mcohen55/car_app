// Trouble codes kept by the car's other computers (brakes, airbags, body and so on).
//
// A basic OBD scan (Mode 03 / 07 / 0A) only reaches the engine and transmission computers. The rest answer the
// newer "read trouble code information" request (UDS service 19, sub-function 02) when asked one by one at their own
// address. This is a read-only request; nothing in the car is changed.
//
// Addresses are Ford's (2011 onward, high-speed CAN on pins 6 and 14, which a plain ELM327 adapter can reach).
// Modules on Ford's slower second network (some climate, seat and door computers) need an adapter that can switch
// networks, so they may not answer here.
import type { ObdTransport } from './elm327';
import { bytesToCode } from './dtc';
import { cleanLines, hexToBytes } from './pids';

export interface CarModule {
  /** CAN address the request goes to, e.g. "760". */
  address: string;
  /** Short name a driver knows. */
  name: string;
  /** What it looks after. */
  role: string;
}

export interface ModuleCode {
  code: string;
  /** UDS failure type byte (the ":11" part some tools show), as two hex digits. */
  failureType: string;
  /** UDS status byte, as two hex digits. */
  status: string;
  /** Module address and name, e.g. "760" / "ABS brakes". */
  address: string;
  module: string;
}

export interface ModuleScan {
  /** Modules that answered (with or without codes). */
  checked: string[];
  /** Modules that didn't answer at all. */
  silent: string[];
  codes: ModuleCode[];
}

export const FORD_MODULES: CarModule[] = [
  { address: '760', name: 'ABS brakes', role: 'anti-lock brakes and stability control' },
  { address: '737', name: 'Airbags', role: 'airbags and seat-belt tensioners' },
  { address: '726', name: 'Body', role: 'lights, locks, wipers, keys and alarm' },
  { address: '720', name: 'Instrument cluster', role: 'gauges and warning lights' },
  { address: '730', name: 'Power steering', role: 'electric power steering' },
  { address: '716', name: 'Network gateway', role: 'passes messages between the car’s networks' },
  { address: '7D0', name: 'SYNC screen', role: 'touch screen, phone and audio' },
  { address: '7E1', name: 'Transmission', role: 'gear shifting' },
  { address: '703', name: 'All-wheel drive', role: 'all-wheel drive coupling' },
  { address: '724', name: 'Steering column', role: 'steering wheel switches and turn signals' },
  { address: '736', name: 'Parking sensors', role: 'parking sensors and rear camera' },
  { address: '706', name: 'Front camera', role: 'lane keeping camera' },
  { address: '764', name: 'Cruise radar', role: 'adaptive cruise and collision warning' },
  { address: '765', name: 'Seat sensor', role: 'passenger seat occupant sensor for the airbags' },
  { address: '733', name: 'Climate', role: 'heating and air conditioning' },
  { address: '7A7', name: 'Climate buttons', role: 'dash climate and audio buttons' },
];

/** Modules to ask, for this car. Empty when we don't know its addresses yet. */
export function modulesFor(make: string): CarModule[] {
  return /^(ford|lincoln|mercury)/i.test(make.trim()) ? FORD_MODULES : [];
}

/** Ask only for codes that failed or are waiting to be confirmed (status bits 0, 2 and 3). */
const STATUS_MASK = '0D';

/**
 * Parse a "59 02 <availability> [DTC-high DTC-mid failure-type status]..." reply.
 * Returns null when the module refused or gave no 59 02 reply.
 */
export function parseUdsDtcs(raw: string): Omit<ModuleCode, 'address' | 'module'>[] | null {
  const lines = cleanLines(raw);
  if (!lines.length) return null;
  // Multi-frame: the first line is the byte length, the rest are indexed frames.
  const joined = lines.length > 1 && /^[0-9A-F]{3}$/.test(lines[0]) ? lines.slice(1).join('') : lines.join('');
  // A module may first say "busy, wait" (7F 19 78) before the real answer.
  const idx = joined.indexOf('5902');
  if (idx === -1 || idx % 2) return null;
  const b = hexToBytes(joined.slice(idx + 4));
  const out: Omit<ModuleCode, 'address' | 'module'>[] = [];
  const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
  // b[0] is the availability mask; then 4-byte records.
  for (let i = 1; i + 3 < b.length; i += 4) {
    const code = bytesToCode(b[i], b[i + 1]);
    if (!code) continue;
    if (!out.some((c) => c.code === code && c.failureType === hex(b[i + 2])))
      out.push({ code, failureType: hex(b[i + 2]), status: hex(b[i + 3]) });
  }
  return out;
}

/** CAN address modules answer from: request address + 8. */
const replyAddress = (addr: string) => (parseInt(addr, 16) + 8).toString(16).toUpperCase();

/**
 * Ask each module for its trouble codes. Never throws. Always puts the adapter back to talking to every
 * engine computer (header 7DF) when done, so the regular scan and live data keep working.
 */
export async function readModuleCodes(t: ObdTransport, modules: CarModule[], onProgress?: (done: number, total: number, name: string) => void): Promise<ModuleScan> {
  const scan: ModuleScan = { checked: [], silent: [], codes: [] };
  try {
    for (const [i, m] of modules.entries()) {
      onProgress?.(i, modules.length, m.name);
      try {
        await t.send('ATSH' + m.address);
        await t.send('ATCRA' + replyAddress(m.address));
        const found = parseUdsDtcs(await t.send('1902' + STATUS_MASK, 2500));
        if (!found) {
          scan.silent.push(m.name);
          continue;
        }
        scan.checked.push(m.name);
        for (const c of found) scan.codes.push({ ...c, address: m.address, module: m.name });
      } catch {
        scan.silent.push(m.name);
      }
    }
  } finally {
    await t.send('ATCRA').catch(() => undefined);
    await t.send('ATSH7DF').catch(() => undefined);
  }
  onProgress?.(modules.length, modules.length, '');
  return scan;
}

/** UDS status byte, in words. */
export function moduleCodeState(status: string): 'active' | 'stored' | 'pending' {
  const s = parseInt(status, 16) || 0;
  if (s & 0x01) return 'active';
  if (s & 0x08) return 'stored';
  return 'pending';
}

export const MODULE_STATE_TEXT = {
  active: 'Happening now',
  stored: 'Stored',
  pending: 'Pending',
} as const;

/** The most common UDS failure types (ISO 14229 / SAE J2012 "failure type byte"), in plain words. */
const FAILURE_TYPES: Record<string, string> = {
  '00': 'No more detail given',
  '01': 'General electrical fault',
  '02': 'General signal fault',
  '04': 'Internal fault',
  '07': 'Mechanical fault',
  '08': 'Bus signal or message fault',
  '11': 'Circuit shorted to ground',
  '12': 'Circuit shorted to battery power',
  '13': 'Circuit open (broken wire or loose plug)',
  '14': 'Circuit shorted to ground or open',
  '15': 'Circuit shorted to battery or open',
  '16': 'Circuit voltage below threshold',
  '17': 'Circuit voltage above threshold',
  '1C': 'Circuit voltage out of range',
  '1D': 'Circuit current out of range',
  '1E': 'Circuit resistance out of range',
  '24': 'Signal stuck low',
  '25': 'Signal stuck high',
  '29': 'Signal invalid',
  '2F': 'Signal erratic',
  '31': 'No signal',
  '41': 'General checksum failure',
  '42': 'General memory failure',
  '44': 'Data memory failure',
  '46': 'Calibration or parameter memory failure',
  '49': 'Internal electronic failure',
  '4A': 'Incorrect component installed',
  '4B': 'Over temperature',
  '51': 'Not programmed',
  '54': 'Missing calibration',
  '55': 'Not configured',
  '62': 'Signal compare failure',
  '64': 'Signal plausibility failure',
  '68': 'Event information (logged for the record)',
  '71': 'Actuator stuck',
  '72': 'Actuator stuck open',
  '73': 'Actuator stuck closed',
  '77': 'Commanded position not reachable',
  '81': 'Invalid serial data received',
  '82': 'Alive or sequence counter incorrect',
  '86': 'Signal invalid',
  '87': 'Missing message',
  '88': 'Bus off',
  '92': 'Performance or incorrect operation',
  '96': 'Component internal failure',
  '98': 'Component or system over temperature',
};

export function failureTypeText(ft: string): string {
  return FAILURE_TYPES[ft.toUpperCase()] ?? `Failure type ${ft.toUpperCase()}`;
}

/** Which status bits are set, in words, for the technical view. */
export function statusBits(status: string): string[] {
  const s = parseInt(status, 16) || 0;
  const names = [
    'failing right now',
    'failed this drive',
    'pending',
    'confirmed (stored)',
    'not tested since last clear',
    'failed since last clear',
    'not tested this drive',
    'asks for a warning light',
  ];
  return names.filter((_, i) => s & (1 << i));
}
