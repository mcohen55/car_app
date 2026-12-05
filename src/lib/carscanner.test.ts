import { describe, expect, it } from 'vitest';
import { dateFromFileName, num, parseCarScanner, parseDtcReport, splitLabel, tripInsights, type ParsedScan, type ParsedTrip } from './carscanner';

// CSV #1: one reading per row, semicolons, decimal commas (European phone settings).
function longCsv(seconds = 600) {
  const lines = ['"SECONDS";"PID";"VALUE";"UNITS";"LATITUDE";"LONGTITUDE"'];
  for (let s = 0; s <= seconds; s++) {
    const kmh = s < 60 ? 0 : 80; // a minute idling, then 80 km/h (49.7 mph)
    lines.push(`"${s},5";"Vehicle speed";"${kmh}";"km/h";"0";"0"`);
    lines.push(`"${s},6";"Engine RPM";"${kmh ? 2000 : 700}";"rpm";"0";"0"`);
    if (s % 3 === 0) lines.push(`"${s},7";"Engine coolant temperature";"${(90 + (s % 2) / 2).toString().replace('.', ',')}";"°C";"0";"0"`);
    if (s % 5 === 0) lines.push(`"${s},8";"Control module voltage";"14,1";"V";"0";"0"`);
    if (s % 5 === 0) lines.push(`"${s},9";"Long term fuel trim - Bank 1";"12,5";"%";"0";"0"`);
  }
  return lines.join('\r\n');
}

// CSV #3: one column per sensor, commas, units in the header.
function wideCsv() {
  const lines = ['Time (sec),Vehicle speed (mph),Engine RPM (rpm),Engine coolant temperature (°F),Calculated engine load value (%),Fuel consumption (instant) (MPG)'];
  for (let s = 0; s <= 300; s++) lines.push(`${s}.0,${s < 30 ? 0 : 30},${s < 30 ? 650 : 1800},${200},${35},${s < 30 ? 0 : 25}`);
  return lines.join('\n');
}

const REPORT = `Car Scanner ELM OBD2
Version: 1.112.3/201123/GP
DTC report
Connection profile: Ford OBD-II Date: 12/05/2026 8:44:29 AM
============================
OBD-II
DTCs: 2
----------------------------
P0420 [0x0420]
Catalyst System Efficiency Below Threshold (Bank 1)
Status: Confirmed
----------------------------
P0171 [0x0171]
System Too Lean (Bank 1)
Status: Pending fault present, Test has not been completed
============================
ECU Address $1AECU Address $1A
DTCs: 1
----------------------------
U1255 [0xD255]
Serial Data Line Malfunction
Status: Pending fault present, Test has not been completed
============================
ECU Address $6A
No DTC found.
`;

describe('helpers', () => {
  it('reads decimal commas and quotes', () => {
    expect(num('"12,5"')).toBe(12.5);
    expect(num(' 3.25 ')).toBe(3.25);
    expect(num('abc')).toBeNull();
    expect(num('')).toBeNull();
  });
  it('splits units off sensor names', () => {
    expect(splitLabel('Engine RPM (rpm)')).toEqual({ label: 'Engine RPM', unit: 'rpm' });
    expect(splitLabel('Vehicle speed, km/h')).toEqual({ label: 'Vehicle speed', unit: 'km/h' });
    expect(splitLabel('Short term fuel trim (Bank 1)')).toEqual({ label: 'Short term fuel trim (Bank 1)', unit: '' });
  });
  it('dates files by their Car Scanner name', () => {
    const iso = dateFromFileName('2026-12-05 08-30-12.csv')!;
    const d = new Date(iso);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 5, 8, 30]);
  });
});

describe('drive recordings', () => {
  it('reads the one-reading-per-row layout and converts to US units', () => {
    const t = parseCarScanner(longCsv(), '2026-12-05 08-30-12.csv') as ParsedTrip;
    expect(t.kind).toBe('trip');
    expect(t.layout).toBe('rows');
    expect(t.durationSec).toBe(600);
    expect(t.miles).toBeCloseTo(49.7 * (540 / 3600), 0);
    expect(t.maxMph).toBe(50);
    expect(t.maxRpm).toBe(2000);
    expect(t.maxCoolantF).toBe(195);
    expect(t.idleSec).toBeGreaterThan(50);
    expect(t.idleSec).toBeLessThan(70);
    expect(t.startedAt).toBeDefined();
    const labels = t.recording.series.map((s) => s.label);
    expect(labels.slice(0, 3)).toEqual(['Vehicle speed', 'Engine RPM', 'Engine coolant temperature']);
    expect(labels).toContain('Long term fuel trim - Bank 1');
    const speed = t.recording.series[0];
    expect(speed.unit).toBe('mph');
    expect(speed.v.length).toBe(t.recording.grid.length);
    expect(t.recording.grid.length).toBeLessThanOrEqual(480);
  });

  it('keeps every sensor in the one-column-per-sensor layout', () => {
    const t = parseCarScanner(wideCsv(), 'trip.csv') as ParsedTrip;
    expect(t.layout).toBe('columns');
    expect(t.recording.series).toHaveLength(5);
    expect(t.durationSec).toBe(300);
    expect(t.miles).toBeCloseTo(30 * (270 / 3600), 1);
    expect(t.recording.series.find((s) => s.unit === 'mpg')?.max).toBe(25);
  });

  it('flags things worth a look', () => {
    const t = parseCarScanner(longCsv(), 'x.csv') as ParsedTrip;
    const notes = tripInsights(t.recording, t.durationSec);
    expect(notes.some((n) => /lean/i.test(n.title))).toBe(true);
    expect(notes.some((n) => /voltage/i.test(n.title))).toBe(false);
  });

  it('explains files it cannot read', () => {
    expect(() => parseCarScanner('', 'a.csv')).toThrow(/empty/);
    expect(() => parseCarScanner('a,b\n', 'a.csv')).toThrow();
  });
});

describe('trouble code reports', () => {
  it('reads codes, status and module', () => {
    const s = parseCarScanner(REPORT) as ParsedScan;
    expect(s.kind).toBe('codes');
    expect(s.codes.map((c) => c.code)).toEqual(['P0420', 'P0171', 'U1255']);
    expect(s.codes[0]).toMatchObject({ pending: false, module: 'OBD-II', description: 'Catalyst System Efficiency Below Threshold (Bank 1)' });
    expect(s.codes[1].pending).toBe(true);
    expect(s.codes[2].module).toBe('ECU Address $1A');
    expect(s.modules).toEqual(['OBD-II', 'ECU Address $1A', 'ECU Address $6A']);
    expect(s.profile).toBe('Ford OBD-II');
    expect(new Date(s.date!).getDate()).toBe(5);
  });
  it('treats a clean report as no codes', () => {
    const s = parseDtcReport('Car Scanner ELM OBD2\nDTC report\n=====\nOBD-II\nNo DTC found.\n')!;
    expect(s.codes).toEqual([]);
    expect(s.modules).toEqual(['OBD-II']);
  });
  it('finds codes in loosely formatted text', () => {
    const s = parseCarScanner('My codes: P0301 misfire cyl 1, P0300 random misfire') as ParsedScan;
    expect(s.codes.map((c) => c.code)).toEqual(['P0301', 'P0300']);
  });
});
