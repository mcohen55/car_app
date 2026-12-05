import { describe, expect, it } from 'vitest';
import { MAKER_PIDS, decodeMaker } from './pids';
import { misfireVerdict, parseMidSupport, parseMisfire, readMisfires } from './mode06';
import { DemoTransport } from './simulator';
import { crossedLimits, DEFAULT_ALERTS } from './alerts';
import { mpgHistory } from '../drives';
import type { Trip } from '../../db';

const tft = MAKER_PIDS.find((d) => d.key === 'fordTft')!;

describe('Ford transmission temperature', () => {
  it('decodes 1/16 °C steps and rejects nonsense', () => {
    expect(decodeMaker(tft, '621E1C0580\r>')).toBe(88); // 0x0580 / 16
    expect(decodeMaker(tft, '7F2231\r>')).toBeNull(); // "request out of range"
    expect(decodeMaker(tft, '621E1C7FFF\r>')).toBeNull(); // 2047 °C is not a real reading
  });
  it('matches Ford but not Honda', () => {
    expect(tft.make.test('Ford')).toBe(true);
    expect(tft.make.test('Honda')).toBe(false);
  });
  it('warns when the transmission runs hot', () => {
    expect(crossedLimits({ transTemp: 115, runningSec: 0 }, DEFAULT_ALERTS).map((a) => a.id)).toEqual(['trans']);
  });
});

describe('misfire counts (Mode 06)', () => {
  it('reads support bits and one cylinder, including multi-frame responses', () => {
    expect([...parseMidSupport('46A0FE000000>')]).toEqual([0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7]);
    const multi = '012\r0:46A20B240003\r1:0000FFFFA20C24\r2:00050000FFFF00\r>';
    expect(parseMisfire(multi, 0xa2)).toEqual({ recent: 5, average: 3 });
  });
  it('finds the misfiring cylinder on the demo car', async () => {
    const cyls = await readMisfires(new DemoTransport());
    expect(cyls).toHaveLength(6);
    expect(cyls[3]).toEqual({ cylinder: 4, recent: 38, average: 27 });
    expect(misfireVerdict(cyls).title).toBe('Cylinder 4 is misfiring');
  });
  it('calls a clean engine clean and spread misfires shared', () => {
    expect(misfireVerdict([1, 2, 3, 4].map((c) => ({ cylinder: c, recent: 1, average: 0 }))).level).toBe('ok');
    expect(misfireVerdict([1, 2, 3, 4].map((c) => ({ cylinder: c, recent: 30, average: 20 }))).title).toBe('Misfires on several cylinders');
  });
});

describe('MPG history', () => {
  const trip = (day: string, miles: number, mpg: number) => ({ id: 0, vehicleId: 1, startedAt: `${day}T12:00:00Z`, endedAt: `${day}T13:00:00Z`, miles, avgMpg: mpg }) as Trip;
  it('weights by distance, groups by month and flags a drop', () => {
    const h = mpgHistory([trip('2026-10-02', 20, 20), trip('2026-10-09', 20, 20), trip('2026-11-01', 20, 22), trip('2026-11-20', 20, 21), trip('2026-12-01', 20, 16), trip('2026-12-02', 20, 15), trip('2026-12-03', 20, 16), trip('2026-12-04', 0.5, 3)])!;
    expect(h.months.map((m) => m.key)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(h.months[0].mpg).toBe(20);
    expect(h.recentDrives).toBe(3);
    expect(h.note).toMatch(/below your usual/);
  });
  it('needs at least two drives', () => {
    expect(mpgHistory([trip('2026-10-02', 20, 20)])).toBeUndefined();
  });
});
