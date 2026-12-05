import { describe, expect, it } from 'vitest';
import { EXTRA_PIDS, PIDS, PID_BY_KEY, decodeFreeze, decodePid } from './pids';
import { decodeFreezeCode, freezeText, readFreezeFrame } from './freeze';
import { AlertWatcher, DEFAULT_ALERTS, crossedLimits } from './alerts';
import { logPoint, recordingFromLog, type RawLog } from './record';
import { DemoTransport } from './simulator';
import { parseSupported } from './elm327';
import { tripInsights } from '../carscanner';

describe('extra sensors', () => {
  it('decodes fuel trims, timing and wideband air-fuel ratio', () => {
    expect(decodePid(PID_BY_KEY.p07, '410785>')).toBeCloseTo(3.9, 1);
    expect(decodePid(PID_BY_KEY.p06, '41067A>')).toBeCloseTo(-4.7, 1);
    expect(decodePid(PID_BY_KEY.p0E, '410E9C>')).toBe(14);
    expect(decodePid(PID_BY_KEY.p34, '41348000 8000>'.replace(' ', ''))).toBe(1);
    expect(decodePid(PID_BY_KEY.p3C, '413C1194>')).toBe(410);
  });
  it('has unique keys and PIDs', () => {
    const all = [...Object.values(PIDS), ...EXTRA_PIDS];
    expect(new Set(all.map((d) => d.key)).size).toBe(all.length);
    expect(new Set(all.map((d) => d.pid)).size).toBe(all.length);
  });
});

describe('freeze frame', () => {
  it('decodes the triggering code and a value', () => {
    expect(decodeFreezeCode('4202000301\r>')).toBe('P0301');
    expect(decodeFreeze(PIDS.rpm, '420C001AF8\r>')).toBe(1726);
    expect(decodeFreeze(PIDS.rpm, 'NO DATA\r>')).toBeNull();
  });
  it('reads a whole snapshot from the demo car in US units', async () => {
    const t = new DemoTransport();
    const sup = new Set<string>();
    for (const base of [0, 0x20, 0x40, 0x60]) parseSupported(await t.send('01' + base.toString(16).padStart(2, '0')), base).forEach((p) => sup.add(p));
    const f = (await readFreezeFrame(t, sup))!;
    expect(f.code).toBe('P0133');
    const speed = f.values.find((v) => v.label === 'Vehicle speed')!;
    expect(speed.unit).toBe('mph');
    expect(f.values.find((v) => v.label === 'Coolant temp')!.unit).toBe('°F');
    expect(freezeText(f)).toMatch(/^Freeze frame for P0133/);
  });
});

describe('warnings', () => {
  it('flags hot coolant and low charging only with the engine running', () => {
    const hot = crossedLimits({ coolant: 115, runningSec: 0 }, DEFAULT_ALERTS); // 239°F
    expect(hot.map((a) => a.id)).toEqual(['coolant']);
    expect(crossedLimits({ voltage: 12.1, rpm: 0, runningSec: 0 }, DEFAULT_ALERTS)).toEqual([]);
    expect(crossedLimits({ voltage: 12.1, rpm: 800, runningSec: 30 }, DEFAULT_ALERTS).map((a) => a.id)).toEqual(['voltsLow']);
    expect(crossedLimits({ coolant: 115, runningSec: 0 }, { ...DEFAULT_ALERTS, on: false })).toEqual([]);
  });
  it('waits 5 seconds before raising and before clearing', () => {
    const w = new AlertWatcher(5000);
    const hot = crossedLimits({ coolant: 115, runningSec: 0 }, DEFAULT_ALERTS);
    expect(w.update(hot, 0)).toEqual([]);
    expect(w.update(hot, 4000)).toEqual([]);
    expect(w.update(hot, 5000).map((a) => a.id)).toEqual(['coolant']);
    expect(w.update(hot, 6000)).toEqual([]); // sounds once
    expect(w.update([], 7000)).toEqual([]);
    expect(w.active).toHaveLength(1);
    w.update([], 12500);
    expect(w.active).toHaveLength(0);
  });
});

describe('live drive recording', () => {
  it('builds graphs, a route and notes from raw readings', () => {
    const log: RawLog = new Map();
    for (let s = 0; s < 600; s++) {
      logPoint(log, 'speed', s, 60 + Math.sin(s / 20) * 20); // km/h
      logPoint(log, 'rpm', s, 1800);
      if (s % 5 === 0) logPoint(log, 'coolant', s, 118); // 244°F
      if (s % 10 === 0) logPoint(log, 'p07', s, 14);
      if (s % 3 === 0) {
        logPoint(log, 'lat', s, 40 + s / 10000);
        logPoint(log, 'lon', s, -75 + s / 10000);
      }
    }
    const b = recordingFromLog(log)!;
    const labels = b.recording.series.map((x) => x.label);
    expect(labels.slice(0, 3)).toEqual(['Vehicle speed', 'Engine RPM', 'Coolant temp']);
    expect(labels).toContain('Latitude');
    expect(b.recording.series.find((x) => x.label === 'Vehicle speed')!.unit).toBe('mph');
    expect(b.maxCoolantF).toBe(244);
    expect(b.durationSec).toBe(599);
    const notes = tripInsights(b.recording, b.durationSec).map((n) => n.title);
    expect(notes).toContain('Engine ran hot');
    expect(notes).toContain('Engine running lean on bank 1');
  });
  it('returns nothing for an empty log', () => {
    expect(recordingFromLog(new Map())).toBeUndefined();
  });
});
