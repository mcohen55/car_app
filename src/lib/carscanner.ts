// Read what the Car Scanner app (iPhone/Android) exports: recorded drives (CSV) and trouble code reports (text).
// Car Scanner has three CSV layouts: "CSV #1" is one reading per row (SECONDS;PID;VALUE;UNITS[;LATITUDE;LONGTITUDE]),
// "CSV #2" and "CSV #3" are one column per sensor (#3 fills the gaps). Separators and decimal commas follow the
// phone's region, so all of that is detected rather than assumed.

/** One sensor, resampled onto the trip's shared time grid. Values are in US units. */
export interface TripSeries {
  key: string;
  label: string;
  unit: string;
  /** One value per grid point; null where the sensor had no reading. */
  v: (number | null)[];
  /** From every raw reading, not the resampled points. */
  min: number;
  max: number;
  avg: number;
  /** Number of raw readings. */
  n: number;
}

export interface TripRecording {
  /** Seconds since the start of the recording, one per point. */
  grid: number[];
  series: TripSeries[];
}

export interface TripInsight {
  level: 'ok' | 'warn' | 'bad';
  title: string;
  detail: string;
}

export interface ParsedTrip {
  kind: 'trip';
  /** Best guess at when the drive started (ISO). From the file name, a clock column, or the file's date. */
  startedAt?: string;
  durationSec: number;
  miles: number;
  avgMpg?: number;
  maxRpm?: number;
  avgMph?: number;
  maxMph?: number;
  idleSec?: number;
  maxCoolantF?: number;
  recording: TripRecording;
  layout: 'rows' | 'columns';
}

export interface ScanCode {
  code: string;
  description?: string;
  status?: string;
  /** Which computer in the car reported it, e.g. "OBD-II" or "ECU Address $1A". */
  module?: string;
  pending: boolean;
}

export interface ParsedScan {
  kind: 'codes';
  date?: string;
  codes: ScanCode[];
  /** Modules that answered, including ones with no codes. */
  modules: string[];
  profile?: string;
}

export type CarScannerImport = ParsedTrip | ParsedScan;

const MAX_POINTS = 480;

// ---------- small helpers ----------

function detectDelimiter(line: string): string {
  const counts: [string, number][] = [';', '\t', ','].map((d) => [d, line.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

/** CSV split for one delimiter, honoring quotes. */
export function splitRows(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

/** "12,5" or "12.5" or " 1 234.5 " → number. Anything else → null. */
export function num(raw: string | undefined): number | null {
  if (raw == null) return null;
  let s = raw.trim().replace(/^"|"$/g, '').replace(/\s/g, '');
  if (!s) return null;
  if (/^[-+]?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "Engine RPM (rpm)" / "Engine RPM, rpm" / "Engine RPM [rpm]" → label + unit. */
export function splitLabel(header: string): { label: string; unit: string } {
  const h = header.trim().replace(/^"|"$/g, '');
  let m = h.match(/^(.*\S)\s*[([]([^()[\]]{1,14})[)\]]$/);
  if (m && !/^(avg\.?|average|instant|bank \d|sensor \d|b\d ?s\d|commanded|actual|absolute|relative)$/i.test(m[2].trim()))
    return { label: m[1].trim(), unit: m[2].trim() };
  m = h.match(/^(.*\S),\s*([^,]{1,12})$/);
  if (m) return { label: m[1].trim(), unit: m[2].trim() };
  return { label: h, unit: '' };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sensor';

interface Conv {
  unit: string;
  f: (x: number) => number | null;
}

/** Metric → US units, so a drive reads the same as the rest of the app. */
export function toUsUnits(unitRaw: string): Conv {
  const u = unitRaw.trim();
  const l = u.toLowerCase().replace(/\s/g, '');
  const keep = (unit = u): Conv => ({ unit, f: (x) => x });
  if (l === 'km/h' || l === 'kph' || l === 'kmh') return { unit: 'mph', f: (x) => x * 0.621371 };
  if (l === '°c' || l === 'c' || l === '℃' || l === 'degc' || l === '°с') return { unit: '°F', f: (x) => x * 1.8 + 32 };
  if (l === '°f' || l === 'f' || l === '℉') return keep('°F');
  if (l === 'km') return { unit: 'mi', f: (x) => x * 0.621371 };
  if (l === 'm' ) return { unit: 'ft', f: (x) => x * 3.28084 };
  if (l === 'l/100km') return { unit: 'mpg', f: (x) => (x > 0.5 ? 235.215 / x : null) };
  if (l === 'km/l') return { unit: 'mpg', f: (x) => x * 2.35215 };
  if (l === 'mpg' || l === 'mpg(us)') return keep('mpg');
  if (l === 'mpg(uk)' || l === 'mpg(imp)') return { unit: 'mpg', f: (x) => x * 0.832674 };
  if (l === 'l/h') return { unit: 'gal/h', f: (x) => x * 0.264172 };
  if (l === 'l') return { unit: 'gal', f: (x) => x * 0.264172 };
  if (l === 'kpa') return { unit: 'psi', f: (x) => x * 0.145038 };
  if (l === 'bar') return { unit: 'psi', f: (x) => x * 14.5038 };
  if (l === 'mbar' || l === 'hpa') return { unit: 'psi', f: (x) => x * 0.0145038 };
  if (l === 'nm' || l === 'n·m' || l === 'n*m') return { unit: 'lb-ft', f: (x) => x * 0.737562 };
  if (l === 'kw') return { unit: 'hp', f: (x) => x * 1.34102 };
  return keep();
}

/** Car Scanner sometimes leaves the unit out of the name; guess it from well-known sensor names. */
function guessUnit(label: string): string {
  const l = label.toLowerCase();
  if (/rpm/.test(l)) return 'rpm';
  if (/speed/.test(l)) return 'km/h';
  if (/temp/.test(l)) return '°C';
  if (/voltage/.test(l)) return 'V';
  if (/trim|load|throttle|position|level|percent|%/.test(l)) return '%';
  return '';
}

// ---------- reading a CSV into raw sensor tracks ----------

export interface Track {
  label: string;
  unit: string;
  t: number[];
  v: number[];
}

/** "08:30:12.5" → seconds; a date-time → epoch seconds; a number → itself. */
function timeValue(raw: string): { s: number; clock: boolean } | null {
  const n = num(raw);
  if (n != null) return { s: n > 1e11 ? n / 1000 : n, clock: n > 1e9 };
  const s = raw.trim().replace(/^"|"$/g, '');
  const hms = s.match(/^(\d{1,2}):(\d{2}):(\d{2}(?:[.,]\d+)?)$/);
  if (hms) return { s: +hms[1] * 3600 + +hms[2] * 60 + Number(hms[3].replace(',', '.')), clock: false };
  const d = Date.parse(s.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T'));
  if (!Number.isNaN(d)) return { s: d / 1000, clock: true };
  return null;
}

const TIME_COL = /^(seconds?|sec|time|timestamp|date ?time|time ?\(s(ec)?\)|time, ?s(ec)?|elapsed.*)$/i;

function readRows(rows: string[][]): { tracks: Track[]; clockStart?: number } | null {
  const head = rows[0].map((h) => h.trim().replace(/^﻿/, '').replace(/^"|"$/g, ''));
  const lower = head.map((h) => h.toLowerCase());
  const tCol = lower.findIndex((h) => /^(seconds?|time|timestamp|sec)$/.test(h));
  const pCol = lower.findIndex((h) => /^(pid|name|parameter|sensor)$/.test(h));
  const vCol = lower.findIndex((h) => h === 'value');
  if (tCol < 0 || pCol < 0 || vCol < 0) return null;
  const uCol = lower.findIndex((h) => /^units?$/.test(h));
  const latCol = lower.findIndex((h) => /^lat(itude)?$/.test(h));
  const lonCol = lower.findIndex((h) => /^(lon|lng|long|longitude|longtitude)$/.test(h));
  const tracks = new Map<string, Track>();
  let clock = false;
  const add = (label: string, unit: string, t: number, v: number) => {
    const k = `${label}|${unit}`;
    let tr = tracks.get(k);
    if (!tr) tracks.set(k, (tr = { label, unit, t: [], v: [] }));
    tr.t.push(t);
    tr.v.push(v);
  };
  for (const r of rows.slice(1)) {
    const tv = timeValue(r[tCol] ?? '');
    const v = num(r[vCol]);
    const name = (r[pCol] ?? '').trim();
    if (!tv || !name) continue;
    clock ||= tv.clock;
    if (v != null) {
      const split = splitLabel(name);
      add(split.label, (uCol >= 0 ? r[uCol]?.trim() : '') || split.unit || guessUnit(split.label), tv.s, v);
    }
    const lat = num(r[latCol]);
    const lon = num(r[lonCol]);
    if (lat && lon) {
      add('Latitude', '°', tv.s, lat);
      add('Longitude', '°', tv.s, lon);
    }
  }
  const list = [...tracks.values()];
  if (!list.length) return null;
  return { tracks: list, clockStart: clock ? Math.min(...list.map((t) => Math.min(...t.t))) : undefined };
}

function readColumns(rows: string[][]): { tracks: Track[]; clockStart?: number } | null {
  const head = rows[0].map((h) => h.trim().replace(/^﻿/, '').replace(/^"|"$/g, ''));
  let tCol = head.findIndex((h) => TIME_COL.test(h.trim()) || /^time\b/i.test(h));
  if (tCol < 0) tCol = 0;
  const tracks: (Track | null)[] = head.map((h, i) => {
    if (i === tCol || !h) return null;
    const { label, unit } = splitLabel(h);
    return { label, unit: unit || guessUnit(label), t: [], v: [] };
  });
  let clock = false;
  let any = false;
  for (const r of rows.slice(1)) {
    const tv = timeValue(r[tCol] ?? '');
    if (!tv) continue;
    clock ||= tv.clock;
    for (let i = 0; i < head.length; i++) {
      const tr = tracks[i];
      const v = num(r[i]);
      if (!tr || v == null) continue;
      tr.t.push(tv.s);
      tr.v.push(v);
      any = true;
    }
  }
  if (!any) return null;
  const list = tracks.filter((t): t is Track => !!t && t.v.length > 0);
  return { tracks: list, clockStart: clock ? Math.min(...list.map((t) => Math.min(...t.t))) : undefined };
}

// ---------- turning tracks into a trip ----------

const isSpeed = (s: { label: string; unit: string }) => s.unit === 'mph' && /speed/i.test(s.label) && !/avg|average|max|limit|wheel|fan|shaft/i.test(s.label);
const isRpm = (s: { label: string; unit: string }) => /rpm/i.test(s.unit + s.label) && /engine|^rpm/i.test(s.label) && !/desired|target|idle/i.test(s.label);
const isCoolant = (s: { label: string; unit: string }) => s.unit === '°F' && /coolant/i.test(s.label);

/** Sensor shown first on the drive page: the ones people look at most. */
export function rank(s: { label: string; unit: string }): number {
  const l = s.label.toLowerCase();
  if (isSpeed(s)) return 0;
  if (isRpm(s)) return 1;
  if (isCoolant(s)) return 2;
  if (s.unit === 'mpg' && !/avg|average/.test(l)) return 3;
  if (/voltage/.test(l)) return 4;
  if (/transmission|trans\b|atf/.test(l) && s.unit === '°F') return 5;
  if (/oil/.test(l) && s.unit === '°F') return 6;
  if (/load/.test(l)) return 7;
  if (/throttle/.test(l)) return 8;
  if (/fuel trim/.test(l)) return 9;
  if (/intake air temp/.test(l)) return 10;
  if (/fuel level/.test(l)) return 11;
  if (/latitude|longitude/.test(l)) return 99;
  return 50;
}

const roundValue = (x: number) => (Math.abs(x) >= 100 ? Math.round(x * 10) / 10 : Math.round(x * 1000) / 1000);

export function buildTrip(tracks: Track[], clockStart: number | undefined, layout: ParsedTrip['layout']): ParsedTrip {
  // Convert units, drop empty/duplicate-name tracks.
  const conv = tracks.map((t) => {
    const c = toUsUnits(t.unit);
    const pairs: [number, number][] = [];
    for (let i = 0; i < t.v.length; i++) {
      const y = c.f(t.v[i]);
      if (y != null && Number.isFinite(y)) pairs.push([t.t[i], y]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    return { label: t.label, unit: c.unit, t: pairs.map((p) => p[0]), v: pairs.map((p) => p[1]) };
  }).filter((t) => t.v.length > 0);

  const t0 = Math.min(...conv.map((t) => t.t[0]));
  const t1 = Math.max(...conv.map((t) => t.t[t.t.length - 1]));
  const duration = Math.max(1, t1 - t0);
  const points = Math.max(2, Math.min(MAX_POINTS, Math.ceil(duration) + 1));
  const step = duration / (points - 1);
  const grid = Array.from({ length: points }, (_, i) => roundValue(i * step));

  const used = new Set<string>();
  const series: TripSeries[] = conv.map((t) => {
    // GPS positions need 6 decimals (about 10 cm); 3 would snap the route to a 100 m grid.
    const round = /^(latitude|longitude)$/i.test(t.label) ? (x: number) => Math.round(x * 1e6) / 1e6 : roundValue;
    const sums = new Array<number>(points).fill(0);
    const counts = new Array<number>(points).fill(0);
    let total = 0;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < t.v.length; i++) {
      const b = Math.min(points - 1, Math.round((t.t[i] - t0) / step));
      sums[b] += t.v[i];
      counts[b]++;
      total += t.v[i];
      min = Math.min(min, t.v[i]);
      max = Math.max(max, t.v[i]);
    }
    let key = slug(`${t.label}-${t.unit}`);
    while (used.has(key)) key += '-2';
    used.add(key);
    return {
      key,
      label: t.label,
      unit: t.unit,
      v: sums.map((s, i) => (counts[i] ? round(s / counts[i]) : null)),
      min: round(min),
      max: round(max),
      avg: round(total / t.v.length),
      n: t.v.length,
    };
  });
  series.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));

  // Summary from the raw readings.
  const speed = conv.find(isSpeed);
  const rpm = conv.find(isRpm);
  const coolant = conv.find(isCoolant);
  let miles = 0;
  let idleSec = 0;
  if (speed) {
    for (let i = 1; i < speed.t.length; i++) {
      const dt = speed.t[i] - speed.t[i - 1];
      if (dt <= 0 || dt > 15) continue; // a gap in the log, not a stretch of driving
      miles += ((speed.v[i] + speed.v[i - 1]) / 2) * (dt / 3600);
    }
  }
  const dist = conv.find((t) => t.unit === 'mi' && /distance|odometer|trip/i.test(t.label) && !/since|mil |dtc|clear/i.test(t.label));
  if (dist && dist.v.length > 1) {
    const d = dist.v[dist.v.length - 1] - dist.v[0];
    const fromStart = /total|trip/i.test(dist.label) && dist.v[0] < 1 ? dist.v[dist.v.length - 1] : d;
    if (fromStart > 0 && (!speed || Math.abs(fromStart - miles) < Math.max(1, miles * 0.5))) miles = fromStart;
  }
  if (speed && rpm) {
    const vSpeed = series.find((s) => s.label === speed.label && s.unit === speed.unit)!.v;
    const vRpm = series.find((s) => s.label === rpm.label && s.unit === rpm.unit)!.v;
    let lastS: number | null = null;
    let lastR: number | null = null;
    for (let i = 0; i < points; i++) {
      lastS = vSpeed[i] ?? lastS;
      lastR = vRpm[i] ?? lastR;
      if (lastS != null && lastR != null && lastS < 1 && lastR > 300) idleSec += step;
    }
  }

  let avgMpg: number | undefined;
  const avgSeries = conv.find((t) => t.unit === 'mpg' && /avg|average|trip/i.test(t.label));
  const rate = conv.find((t) => t.unit === 'gal/h' && /fuel|consumption/i.test(t.label));
  const used2 = conv.find((t) => t.unit === 'gal' && /fuel.*(used|consumed)|consumed/i.test(t.label));
  if (avgSeries) avgMpg = avgSeries.v[avgSeries.v.length - 1];
  else if (used2 && miles > 0.2) {
    const g = used2.v[used2.v.length - 1] - (used2.v[0] < used2.v[used2.v.length - 1] * 0.2 ? 0 : used2.v[0]);
    if (g > 0) avgMpg = miles / g;
  } else if (rate && miles > 0.2) {
    let gal = 0;
    for (let i = 1; i < rate.t.length; i++) {
      const dt = rate.t[i] - rate.t[i - 1];
      if (dt > 0 && dt <= 15) gal += ((rate.v[i] + rate.v[i - 1]) / 2) * (dt / 3600);
    }
    if (gal > 0) avgMpg = miles / gal;
  }
  // Only an instant-MPG sensor: weight each moment by the distance covered then.
  const inst = series.find((x) => x.unit === 'mpg' && !/avg|average|trip/i.test(x.label));
  const vSpd = speed && series.find((x) => x.label === speed.label && x.unit === speed.unit);
  if (avgMpg === undefined && inst && vSpd && miles > 0.2) {
    let m = 0;
    let gal = 0;
    let lastMpg: number | null = null;
    for (let i = 0; i < points; i++) {
      lastMpg = inst.v[i] ?? lastMpg;
      const mph = vSpd.v[i];
      if (mph == null || mph < 1 || !lastMpg || lastMpg <= 0) continue;
      const d = (mph * step) / 3600;
      m += d;
      gal += d / Math.min(lastMpg, 99);
    }
    if (gal > 0) avgMpg = m / gal;
  }
  if (avgMpg !== undefined && !(avgMpg > 0 && avgMpg < 150)) avgMpg = undefined;

  const drivingSec = duration - idleSec;
  return {
    kind: 'trip',
    startedAt: clockStart ? new Date(clockStart * 1000).toISOString() : undefined,
    durationSec: Math.round(duration),
    miles: Math.round(miles * 10) / 10,
    avgMpg: avgMpg !== undefined ? Math.round(avgMpg * 10) / 10 : undefined,
    maxRpm: rpm ? Math.round(Math.max(...rpm.v)) : undefined,
    avgMph: speed && drivingSec > 30 && miles > 0 ? Math.round((miles / (drivingSec / 3600)) * 10) / 10 : undefined,
    maxMph: speed ? Math.round(Math.max(...speed.v)) : undefined,
    idleSec: speed && rpm ? Math.round(idleSec) : undefined,
    maxCoolantF: coolant ? Math.round(Math.max(...coolant.v)) : undefined,
    recording: { grid, series },
    layout,
  };
}

// ---------- trouble code report ----------

const CODE_RE = /\b([PCBU][0-3][0-9A-F]{3})\b/;

/** Car Scanner's "DTC report" text (shared from its trouble codes screen). */
export function parseDtcReport(text: string): ParsedScan | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const codes: ScanCode[] = [];
  const modules: string[] = [];
  let module: string | undefined;
  let date: string | undefined;
  let profile: string | undefined;
  let expectModule = false;
  let last: ScanCode | undefined;
  for (const line of lines) {
    if (!line) continue;
    const dm = line.match(/Date:\s*(.+)$/i);
    if (dm) {
      const d = Date.parse(dm[1].trim());
      if (!Number.isNaN(d)) date = new Date(d).toISOString();
    }
    const pm = line.match(/Connection profile:\s*(.*?)(?:\s*Date:.*)?$/i);
    if (pm) profile = pm[1].trim() || undefined;
    if (/^={4,}/.test(line)) {
      expectModule = true;
      last = undefined;
      continue;
    }
    if (/^-{4,}/.test(line)) {
      last = undefined;
      continue;
    }
    if (expectModule) {
      expectModule = false;
      // "ECU Address $1AECU Address $1A" appears in real reports; keep one copy.
      const half = line.length % 2 === 0 ? line.slice(0, line.length / 2) : '';
      module = half && half + half === line ? half : line;
      if (!modules.includes(module)) modules.push(module);
      continue;
    }
    const cm = line.match(new RegExp(`^${CODE_RE.source}`));
    if (cm) {
      last = { code: cm[1], module, pending: false };
      codes.push(last);
      continue;
    }
    if (!last) continue;
    if (/^status:/i.test(line)) {
      last.status = line.replace(/^status:\s*/i, '');
      const s = last.status.toLowerCase();
      last.pending = /pending/.test(s) && !/confirmed|stored|current|active|permanent/.test(s);
    } else if (!last.description && !/^(dtcs?:|no dtc)/i.test(line)) last.description = line;
  }
  if (!codes.length) {
    // Not the usual layout: still pick out any codes in the text.
    const seen = new Set<string>();
    for (const line of lines) {
      for (const m of line.matchAll(new RegExp(CODE_RE.source, 'g'))) {
        if (seen.has(m[1])) continue;
        seen.add(m[1]);
        codes.push({ code: m[1], pending: /pending/i.test(line), description: line.replace(m[1], '').replace(/^[\s:–-]+/, '') || undefined });
      }
    }
  }
  const looksLikeReport = /dtc report|no dtc found|car scanner/i.test(text);
  if (!codes.length && !looksLikeReport) return null;
  // The same code can come from two modules; keep both, but not exact repeats.
  const unique = codes.filter((c, i) => codes.findIndex((d) => d.code === c.code && d.module === c.module) === i);
  return { kind: 'codes', date, codes: unique, modules, profile };
}

// ---------- entry point ----------

/** Car Scanner names files by start time: "2026-12-05 08-30-12.csv". */
export function dateFromFileName(name: string): string | undefined {
  const m = name.match(/(\d{4})-(\d{2})-(\d{2})[ _T]+(\d{2})[-_.:](\d{2})[-_.:](\d{2})/);
  if (!m) return undefined;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export class ImportError extends Error {}

/** Work out what was shared (a drive or a code report) and read it. */
export function parseCarScanner(text: string, fileName = ''): CarScannerImport {
  const clean = text.replace(/^﻿/, '');
  if (!clean.trim()) throw new ImportError('That file is empty.');
  const firstLine = clean.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const isCsvName = /\.csv$/i.test(fileName);
  const looksTabular = (firstLine.match(/[;,\t]/g)?.length ?? 0) >= 1 && !/dtc report|car scanner elm/i.test(firstLine);
  if (isCsvName || (looksTabular && !CODE_RE.test(firstLine))) {
    const rows = splitRows(clean, detectDelimiter(firstLine));
    if (rows.length < 2) throw new ImportError('That file has no readings in it.');
    const long = readRows(rows);
    const read = long ?? readColumns(rows);
    if (!read || !read.tracks.length) throw new ImportError("This doesn't look like a Car Scanner recording. In Car Scanner, share the recording as CSV.");
    const trip = buildTrip(read.tracks, read.clockStart, long ? 'rows' : 'columns');
    trip.startedAt ??= dateFromFileName(fileName);
    return trip;
  }
  const scan = parseDtcReport(clean);
  if (scan) return scan;
  throw new ImportError("WrenchRookie couldn't find a drive recording or trouble codes in that. Share a recording as CSV, or a trouble code report.");
}

// ---------- reading a saved drive ----------

export function findSeries(rec: TripRecording | undefined, which: 'speed' | 'rpm' | 'coolant') {
  const test = which === 'speed' ? isSpeed : which === 'rpm' ? isRpm : isCoolant;
  return rec?.series.find(test);
}

/** Plain-English notes on anything in the drive that's worth a second look. */
export function tripInsights(rec: TripRecording | undefined, durationSec = 0): TripInsight[] {
  if (!rec) return [];
  const out: TripInsight[] = [];
  const find = (re: RegExp, unit?: string) => rec.series.filter((s) => re.test(s.label) && (!unit || s.unit === unit));
  const rpm = findSeries(rec, 'rpm');
  const running = (i: number) => (rpm ? (rpm.v[i] ?? 0) > 500 : true);

  const coolant = findSeries(rec, 'coolant');
  if (coolant) {
    if (coolant.max >= 240) out.push({ level: 'bad', title: 'Engine ran hot', detail: `Coolant reached ${Math.round(coolant.max)}°F. Most engines run about 195–220°F. Check the coolant level when the engine is cold, and watch the temperature gauge.` });
    else if (coolant.max >= 228) out.push({ level: 'warn', title: 'Engine ran warm', detail: `Coolant peaked at ${Math.round(coolant.max)}°F, a little above the usual 195–220°F. Worth watching on hot days or when towing.` });
    else if (durationSec > 15 * 60 && coolant.max < 165) out.push({ level: 'warn', title: 'Engine never fully warmed up', detail: `After ${Math.round(durationSec / 60)} minutes the coolant only reached ${Math.round(coolant.max)}°F. A thermostat stuck open is a common cause; it hurts mileage and heater output.` });
  }

  const volts = find(/voltage/i, 'V').find((s) => /module|battery|obd|ecu|system/i.test(s.label)) ?? find(/voltage/i, 'V')[0];
  if (volts && volts.max > 9) {
    const runVals = volts.v.filter((x, i): x is number => x != null && running(i));
    if (runVals.length > 5) {
      const lo = Math.min(...runVals);
      const hi = Math.max(...runVals);
      if (lo < 12.6) out.push({ level: 'warn', title: 'Low charging voltage', detail: `With the engine running, voltage dropped to ${lo.toFixed(1)} V. It's normally 13.5–14.8 V. The alternator, battery or its cables may need a check.` });
      else if (hi > 15.2) out.push({ level: 'warn', title: 'High charging voltage', detail: `Voltage reached ${hi.toFixed(1)} V with the engine running. Above about 15 V can mean the alternator's regulator is overcharging.` });
    }
  }

  for (const s of find(/long.?term fuel trim|ltft/i, '%')) {
    const bank = s.label.match(/bank\s*(\d)/i)?.[1];
    const where = bank ? ` on bank ${bank}` : '';
    if (s.avg >= 10) out.push({ level: s.avg >= 20 ? 'bad' : 'warn', title: `Engine running lean${where}`, detail: `Long-term fuel trim averaged +${s.avg.toFixed(1)}%. The computer is adding fuel to make up for extra air: vacuum leaks, a dirty air flow sensor or a weak fuel pump are common causes.` });
    else if (s.avg <= -10) out.push({ level: s.avg <= -20 ? 'bad' : 'warn', title: `Engine running rich${where}`, detail: `Long-term fuel trim averaged ${s.avg.toFixed(1)}%. The computer is pulling fuel: a leaking injector, high fuel pressure or a bad oxygen sensor are common causes.` });
  }

  const trans = find(/trans|atf|gearbox/i, '°F')[0];
  if (trans && trans.max >= 230) out.push({ level: trans.max >= 250 ? 'bad' : 'warn', title: 'Transmission ran hot', detail: `Transmission fluid reached ${Math.round(trans.max)}°F. Over about 220°F wears the fluid out faster, so consider an earlier fluid change if this is common.` });

  const oil = find(/oil temp/i, '°F')[0];
  if (oil && oil.max >= 270) out.push({ level: 'warn', title: 'Oil ran hot', detail: `Oil temperature reached ${Math.round(oil.max)}°F. Sustained heat breaks oil down faster.` });

  if (rpm && rpm.max >= 6000) out.push({ level: 'warn', title: 'High engine speed', detail: `The engine reached ${Math.round(rpm.max).toLocaleString('en-US')} rpm on this drive.` });

  if (!out.length) out.push({ level: 'ok', title: 'Nothing unusual', detail: 'The sensors in this recording stayed in their normal ranges.' });
  return out;
}

/** "1 h 12 min" / "14 min" / "45 s". */
export function fmtDuration(sec: number): string {
  if (sec < 60) return `${Math.round(sec)} s`;
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export function fmtValue(x: number | null | undefined, unit = ''): string {
  if (x == null) return '—';
  const a = Math.abs(x);
  const d = unit === 'V' || a < 10 ? (a < 1 ? 2 : 1) : a < 100 && unit !== 'rpm' && unit !== 'mph' && unit !== '°F' ? 1 : 0;
  return x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
}
