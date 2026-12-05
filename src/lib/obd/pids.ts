// Standard SAE J1979 Mode 01 PIDs and decoders for ELM327 responses.

/** The sensors the app uses by name. Every other supported sensor is read from EXTRA_PIDS. */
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
  key: string;
  pid: string; // two hex chars
  /** Plain name, no unit. */
  label: string;
  /** SAE unit as the car sends it (metric). Converted for display with toUsUnits. */
  unit: string;
  bytes: number;
  decode: (b: number[]) => number;
}

const pct = ([a]: number[]) => (a * 100) / 255;
const temp = ([a]: number[]) => a - 40;
const trim = ([a]: number[]) => ((a - 128) * 100) / 128;
const word = ([a, b]: number[]) => a * 256 + b;
const signedWord = ([a, b]: number[]) => { const w = a * 256 + b; return w >= 0x8000 ? w - 0x10000 : w; };
const lambda = ([a, b]: number[]) => ((a * 256 + b) * 2) / 65536;

export const PIDS: Record<PidKey, PidDef> = {
  rpm: { key: 'rpm', pid: '0C', label: 'Engine RPM', unit: 'rpm', bytes: 2, decode: ([a, b]) => (a * 256 + b) / 4 },
  speed: { key: 'speed', pid: '0D', label: 'Vehicle speed', unit: 'km/h', bytes: 1, decode: ([a]) => a },
  coolant: { key: 'coolant', pid: '05', label: 'Coolant temp', unit: '°C', bytes: 1, decode: temp },
  intakeTemp: { key: 'intakeTemp', pid: '0F', label: 'Intake air temp', unit: '°C', bytes: 1, decode: temp },
  throttle: { key: 'throttle', pid: '11', label: 'Throttle position', unit: '%', bytes: 1, decode: pct },
  load: { key: 'load', pid: '04', label: 'Engine load', unit: '%', bytes: 1, decode: pct },
  maf: { key: 'maf', pid: '10', label: 'Mass air flow', unit: 'g/s', bytes: 2, decode: ([a, b]) => (a * 256 + b) / 100 },
  fuelLevel: { key: 'fuelLevel', pid: '2F', label: 'Fuel level', unit: '%', bytes: 1, decode: pct },
  voltage: { key: 'voltage', pid: '42', label: 'Control module voltage', unit: 'V', bytes: 2, decode: ([a, b]) => (a * 256 + b) / 1000 },
  oilTemp: { key: 'oilTemp', pid: '5C', label: 'Oil temp', unit: '°C', bytes: 1, decode: temp },
  map: { key: 'map', pid: '0B', label: 'Intake manifold pressure', unit: 'kPa', bytes: 1, decode: ([a]) => a },
};

const x = (pid: string, label: string, unit: string, bytes: number, decode: (b: number[]) => number): PidDef => ({ key: 'p' + pid, pid, label, unit, bytes, decode });

const O2_POS = ['bank 1 sensor 1', 'bank 1 sensor 2', 'bank 1 sensor 3', 'bank 1 sensor 4', 'bank 2 sensor 1', 'bank 2 sensor 2', 'bank 2 sensor 3', 'bank 2 sensor 4'];

/** Other standard (SAE J1979) sensors. Each car answers only some of them; the app asks which on connect. */
export const EXTRA_PIDS: PidDef[] = [
  x('06', 'Short-term fuel trim bank 1', '%', 1, trim),
  x('07', 'Long-term fuel trim bank 1', '%', 1, trim),
  x('08', 'Short-term fuel trim bank 2', '%', 1, trim),
  x('09', 'Long-term fuel trim bank 2', '%', 1, trim),
  x('0A', 'Fuel pressure', 'kPa', 1, ([a]) => a * 3),
  x('0E', 'Timing advance', '°', 1, ([a]) => a / 2 - 64),
  ...O2_POS.map((pos, i) => x((0x14 + i).toString(16).toUpperCase(), `Oxygen sensor ${pos}`, 'V', 2, ([a]) => a / 200)),
  x('1F', 'Run time since engine start', 's', 2, word),
  x('21', 'Distance driven with check engine light on', 'km', 2, word),
  x('22', 'Fuel rail pressure (vs. manifold)', 'kPa', 2, (b) => word(b) * 0.079),
  x('23', 'Fuel rail pressure', 'kPa', 2, (b) => word(b) * 10),
  ...O2_POS.map((pos, i) => x((0x24 + i).toString(16).toUpperCase(), `Air-fuel ratio ${pos}`, 'λ', 4, lambda)),
  x('2C', 'Commanded EGR', '%', 1, pct),
  x('2D', 'EGR error', '%', 1, trim),
  x('2E', 'Commanded evaporative purge', '%', 1, pct),
  x('30', 'Warm-ups since codes cleared', 'count', 1, ([a]) => a),
  x('31', 'Distance since codes cleared', 'km', 2, word),
  x('32', 'Evap system vapor pressure', 'Pa', 2, (b) => signedWord(b) / 4),
  x('33', 'Barometric pressure', 'kPa', 1, ([a]) => a),
  ...O2_POS.map((pos, i) => x((0x34 + i).toString(16).toUpperCase(), `Air-fuel ratio ${pos}`, 'λ', 4, lambda)),
  x('3C', 'Catalyst temp bank 1 sensor 1', '°C', 2, (b) => word(b) / 10 - 40),
  x('3D', 'Catalyst temp bank 2 sensor 1', '°C', 2, (b) => word(b) / 10 - 40),
  x('3E', 'Catalyst temp bank 1 sensor 2', '°C', 2, (b) => word(b) / 10 - 40),
  x('3F', 'Catalyst temp bank 2 sensor 2', '°C', 2, (b) => word(b) / 10 - 40),
  x('43', 'Absolute engine load', '%', 2, (b) => (word(b) * 100) / 255),
  x('44', 'Commanded air-fuel ratio', 'λ', 2, lambda),
  x('45', 'Relative throttle position', '%', 1, pct),
  x('46', 'Outside air temp', '°C', 1, temp),
  x('47', 'Throttle position B', '%', 1, pct),
  x('49', 'Accelerator pedal position D', '%', 1, pct),
  x('4A', 'Accelerator pedal position E', '%', 1, pct),
  x('4C', 'Commanded throttle', '%', 1, pct),
  x('4D', 'Time run with check engine light on', 'min', 2, word),
  x('4E', 'Time since codes cleared', 'min', 2, word),
  x('52', 'Ethanol in fuel', '%', 1, pct),
  x('59', 'Fuel rail pressure (absolute)', 'kPa', 2, (b) => word(b) * 10),
  x('5A', 'Relative accelerator pedal position', '%', 1, pct),
  x('5D', 'Fuel injection timing', '°', 2, (b) => word(b) / 128 - 210),
  x('5E', 'Engine fuel rate', 'L/h', 2, (b) => word(b) / 20),
  x('61', 'Driver demand torque', '%', 1, ([a]) => a - 125),
  x('62', 'Actual engine torque', '%', 1, ([a]) => a - 125),
  x('63', 'Engine reference torque', 'Nm', 2, word),
];

/**
 * A maker-specific sensor (OBD Mode 22), asked of one computer by its address. These aren't standard, so the app
 * tries each one once on connect and keeps only what answers with a believable value.
 */
export interface MakerPidDef extends PidDef {
  /** Which cars to try it on (matched against the vehicle's make). */
  make: RegExp;
  /** Mode 22 request without spaces, e.g. "221E1C". */
  cmd: string;
  /** Computer addresses to try, in order (e.g. 7E0 = engine computer, 7E1 = transmission). */
  headers: string[];
  /** Readings outside this range mean the guess was wrong for this car. */
  plausible: [number, number];
}

export const MAKER_PIDS: MakerPidDef[] = [
  {
    // Ford's transmission fluid temperature. Signed 16-bit, 1/16 °C per step. The 2017 Explorer's transmission
    // is run by the engine computer (7E0); some Fords use a separate transmission computer (7E1).
    key: 'fordTft', pid: 'F1', label: 'Transmission fluid temp', unit: '°C', bytes: 2,
    decode: (b) => signedWord(b) / 16,
    make: /^ford|^lincoln|^mercury/i, cmd: '221E1C', headers: ['7E0', '7E1'], plausible: [-40, 180],
  },
];

/** Decode a Mode 22 response ("62 1E 1C A B"). */
export function decodeMaker(def: MakerPidDef, raw: string): number | null {
  const prefix = '6' + def.cmd.slice(1);
  for (const line of cleanLines(raw)) {
    const idx = line.indexOf(prefix);
    if (idx === -1) continue;
    const bytes = hexToBytes(line.slice(idx + prefix.length));
    if (bytes.length < def.bytes) continue;
    const v = def.decode(bytes.slice(0, def.bytes));
    return v >= def.plausible[0] && v <= def.plausible[1] ? v : null;
  }
  return null;
}

/** Every sensor the app knows, by key. */
export const ALL_PIDS: PidDef[] = [...Object.values(PIDS), ...EXTRA_PIDS, ...MAKER_PIDS];
export const PID_BY_KEY: Record<string, PidDef> = Object.fromEntries(ALL_PIDS.map((d) => [d.key, d]));

/** Supported-PID bitmaps to ask for on connect (01 00, 01 20, 01 40, 01 60). */
export const SUPPORT_BASES = [0x00, 0x20, 0x40, 0x60];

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

/** Decode a Mode 02 (freeze frame) response: "42 <pid> <frame> <data>". */
export function decodeFreeze(def: PidDef, raw: string, frame = 0): number | null {
  const prefix = '42' + def.pid + frame.toString(16).toUpperCase().padStart(2, '0');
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
