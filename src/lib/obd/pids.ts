// Standard SAE J1979 Mode 01 PIDs and decoders for ELM327 responses.

export type PidKey =
  | 'rpm'
  | 'speed'
  | 'coolant'
  | 'intakeTemp'
  | 'throttle'
  | 'load'
  | 'maf'
  | 'fuelLevel'
  | 'voltage'
  | 'oilTemp'
  | 'map';

export interface PidDef {
  key: PidKey;
  pid: string; // two hex chars
  label: string;
  bytes: number;
  decode: (b: number[]) => number;
}

export const PIDS: Record<PidKey, PidDef> = {
  rpm: { key: 'rpm', pid: '0C', label: 'Engine RPM', bytes: 2, decode: ([a, b]) => (a * 256 + b) / 4 },
  speed: { key: 'speed', pid: '0D', label: 'Vehicle speed (km/h)', bytes: 1, decode: ([a]) => a },
  coolant: { key: 'coolant', pid: '05', label: 'Coolant temp (°C)', bytes: 1, decode: ([a]) => a - 40 },
  intakeTemp: { key: 'intakeTemp', pid: '0F', label: 'Intake air temp (°C)', bytes: 1, decode: ([a]) => a - 40 },
  throttle: { key: 'throttle', pid: '11', label: 'Throttle (%)', bytes: 1, decode: ([a]) => (a * 100) / 255 },
  load: { key: 'load', pid: '04', label: 'Engine load (%)', bytes: 1, decode: ([a]) => (a * 100) / 255 },
  maf: { key: 'maf', pid: '10', label: 'Mass air flow (g/s)', bytes: 2, decode: ([a, b]) => (a * 256 + b) / 100 },
  fuelLevel: { key: 'fuelLevel', pid: '2F', label: 'Fuel level (%)', bytes: 1, decode: ([a]) => (a * 100) / 255 },
  voltage: { key: 'voltage', pid: '42', label: 'Module voltage (V)', bytes: 2, decode: ([a, b]) => (a * 256 + b) / 1000 },
  oilTemp: { key: 'oilTemp', pid: '5C', label: 'Oil temp (°C)', bytes: 1, decode: ([a]) => a - 40 },
  map: { key: 'map', pid: '0B', label: 'Intake pressure (kPa)', bytes: 1, decode: ([a]) => a },
};

/** Strip ELM327 noise (prompt, echoes, SEARCHING..., frame indexes) and return clean hex lines. */
export function cleanLines(raw: string): string[] {
  return raw
    .replace(/>/g, '')
    .split(/[\r\n]+/)
    .map((l) => l.trim().toUpperCase())
    .filter((l) => l && !l.startsWith('SEARCHING') && !l.startsWith('BUS INIT'))
    .map((l) => l.replace(/^[0-9A-F]:\s*/, '')) // multi-frame index "0: "
    .map((l) => l.replace(/\s+/g, ''))
    .filter((l) => /^[0-9A-F]+$/.test(l));
}

export function hexToBytes(hex: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

/** Decode a Mode 01 response. Returns null for NO DATA / unsupported. Uses the first ECU that answers. */
export function decodePid(def: PidDef, raw: string): number | null {
  const prefix = '41' + def.pid;
  for (const line of cleanLines(raw)) {
    const idx = line.indexOf(prefix);
    if (idx === -1) continue;
    const bytes = hexToBytes(line.slice(idx + prefix.length));
    if (bytes.length < def.bytes) continue;
    return def.decode(bytes.slice(0, def.bytes));
  }
  return null;
}

export interface MonitorStatus {
  milOn: boolean;
  dtcCount: number;
  monitors: { name: string; ready: boolean }[];
}

const SPARK_MONITORS = [
  'Catalyst',
  'Heated catalyst',
  'Evaporative system',
  'Secondary air system',
  'A/C refrigerant',
  'Oxygen sensor',
  'Oxygen sensor heater',
  'EGR / VVT system',
];
const COMMON_MONITORS = ['Misfire', 'Fuel system', 'Comprehensive components'];

/** Decode PID 01 01 (MIL, DTC count, emissions readiness) for a spark-ignition engine. */
export function decodeMonitorStatus(raw: string): MonitorStatus | null {
  for (const line of cleanLines(raw)) {
    const idx = line.indexOf('4101');
    if (idx === -1) continue;
    const [a, b, c, d] = hexToBytes(line.slice(idx + 4));
    if (d === undefined) continue;
    const monitors: MonitorStatus['monitors'] = [];
    COMMON_MONITORS.forEach((name, i) => {
      if (b & (1 << i)) monitors.push({ name, ready: !(b & (1 << (i + 4))) });
    });
    SPARK_MONITORS.forEach((name, i) => {
      if (c & (1 << i)) monitors.push({ name, ready: !(d & (1 << i)) });
    });
    return { milOn: (a & 0x80) !== 0, dtcCount: a & 0x7f, monitors };
  }
  return null;
}

/** Decode a Mode 09 PID 02 VIN response (single or multi-frame). */
export function decodeVin(raw: string): string | null {
  const hex = cleanLines(raw).join('');
  const idx = hex.indexOf('4902');
  if (idx === -1) return null;
  const chars = hexToBytes(hex.slice(idx + 4))
    .filter((b) => b >= 0x30 && b <= 0x5a)
    .map((b) => String.fromCharCode(b))
    .join('');
  const vin = chars.slice(-17);
  return vin.length === 17 ? vin : null;
}

export const kmhToMph = (k: number) => k * 0.621371;
export const cToF = (c: number) => (c * 9) / 5 + 32;

/** Instant MPG for a gasoline engine from speed (km/h) and MAF (g/s). Stoichiometric 14.7:1, 6.17 lb/gal. */
export function instantMpg(speedKmh: number, mafGs: number): number | null {
  if (mafGs <= 0.5) return null;
  if (speedKmh < 1) return 0;
  return (7.718 * speedKmh) / mafGs;
}
