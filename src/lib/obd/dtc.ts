import { cleanLines, hexToBytes } from './pids';
import { DTC_LIBRARY, type DtcInfo } from '../../data/dtcCodes';

const LETTERS = ['P', 'C', 'B', 'U'] as const;

/** Turn two raw bytes into a code like P0420. Returns null for the 0000 padding. */
export function bytesToCode(a: number, b: number): string | null {
  if (a === 0 && b === 0) return null;
  const letter = LETTERS[a >> 6];
  const d1 = (a >> 4) & 0x3;
  const d2 = (a & 0xf).toString(16).toUpperCase();
  const rest = b.toString(16).toUpperCase().padStart(2, '0');
  return `${letter}${d1}${d2}${rest}`;
}

/**
 * Parse a Mode 03 / 07 / 0A response. Handles CAN responses (with a count byte),
 * older protocols (no count byte, 3 codes per line) and multi-frame responses.
 */
export function parseDtcResponse(raw: string, mode: '43' | '47' | '4A' = '43'): string[] {
  const lines = cleanLines(raw);
  if (lines.length === 0) return [];
  const codes = new Set<string>();

  // Multi-frame CAN (header line is the byte length, then indexed frames joined together)
  const joined = lines.length > 1 && /^[0-9A-F]{3}$/.test(lines[0]) ? [lines.slice(1).join('')] : lines;

  for (const line of joined) {
    const idx = line.indexOf(mode);
    if (idx !== 0) continue;
    let bytes = hexToBytes(line.slice(2));
    // CAN: first byte is a count; payload is then 2*count bytes
    if (bytes.length % 2 === 1) {
      const count = bytes[0];
      bytes = bytes.slice(1, 1 + count * 2);
    }
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = bytesToCode(bytes[i], bytes[i + 1]);
      if (code) codes.add(code);
    }
  }
  return [...codes];
}

const SYSTEMS: Record<string, string> = {
  P: 'Powertrain (engine and transmission)',
  C: 'Chassis (brakes, steering, suspension)',
  B: 'Body (airbags, climate, lighting)',
  U: 'Network (communication between modules)',
};

const P_SUBSYSTEMS: Record<string, string> = {
  '0': 'Fuel and air metering, auxiliary emissions',
  '1': 'Fuel and air metering',
  '2': 'Fuel and air metering (injector circuit)',
  '3': 'Ignition system or misfire',
  '4': 'Auxiliary emissions controls',
  '5': 'Vehicle speed, idle control and auxiliary inputs',
  '6': 'Computer and output circuits',
  '7': 'Transmission',
  '8': 'Transmission',
  '9': 'Transmission',
  A: 'Hybrid propulsion',
};

export function isValidCode(code: string): boolean {
  return /^[PCBU][0-3][0-9A-F]{3}$/.test(code.trim().toUpperCase());
}

export interface DtcExplanation extends DtcInfo {
  code: string;
  system: string;
  subsystem?: string;
  generic: boolean;
  known: boolean;
}

export function explainCode(input: string): DtcExplanation {
  const code = input.trim().toUpperCase();
  const letter = code[0];
  const generic = code[1] === '0' || code[1] === '2' || (letter === 'P' && code[1] === '3' && code[2] >= '4');
  const info = DTC_LIBRARY[code];
  return {
    code,
    system: SYSTEMS[letter] ?? 'Unknown system',
    subsystem: letter === 'P' ? P_SUBSYSTEMS[code[2]] : undefined,
    generic,
    known: !!info,
    title:
      info?.title ??
      (generic
        ? 'Generic code not in the built-in library yet'
        : 'Manufacturer-specific code. Look it up in your service manual.'),
    severity: info?.severity ?? 'unknown',
    causes: info?.causes ?? [],
    symptoms: info?.symptoms ?? [],
    searchTerms: info?.searchTerms ?? [],
  };
}
