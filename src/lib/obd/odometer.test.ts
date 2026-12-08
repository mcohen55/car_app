import { describe, expect, it } from 'vitest';
import { decodeFordOdometer, decodeStandardOdometer, plausibleMiles, readOdometer } from './odometer';
import type { ObdTransport } from './elm327';

/** A fake adapter that answers from a table and remembers which computer it was pointed at. */
function fake(answers: Record<string, string>): ObdTransport & { sent: string[] } {
  let header = '7DF';
  const sent: string[] = [];
  return {
    name: 'fake',
    sent,
    async send(cmd: string) {
      sent.push(cmd);
      if (cmd.startsWith('ATSH')) {
        header = cmd.slice(4);
        return 'OK\r>';
      }
      return (answers[`${header}:${cmd}`] ?? answers[cmd] ?? 'NO DATA') + '\r>';
    },
    async disconnect() {},
  } as unknown as ObdTransport & { sent: string[] };
}

describe('odometer from the car', () => {
  it('decodes the standard reading in tenths of a kilometre', () => {
    // 0x0020C4A0 = 2,147,488 → 214,748.8 km
    expect(decodeStandardOdometer('41A60020C4A0')).toBeCloseTo(214748.8, 1);
    expect(decodeStandardOdometer('NO DATA')).toBeNull();
  });
  it('decodes Ford DD01 in whole kilometres', () => {
    expect(decodeFordOdometer('62DD0101A2C3')).toBe(0x01a2c3);
    expect(decodeFordOdometer('7F2231')).toBeNull();
  });
  it('ignores readings far from the known mileage', () => {
    expect(plausibleMiles(160934.4, 99_000)).toBe(100_000);
    expect(plausibleMiles(160934.4, 0)).toBe(100_000);
    expect(plausibleMiles(16093.4, 99_000)).toBeNull(); // 10,000 mi: far behind
    expect(plausibleMiles(1_609_344, 99_000)).toBeNull(); // 1,000,000 mi
  });
  it('uses the standard reading first', async () => {
    const t = fake({ '01A6': '41A6000F4240' }); // 100,000.0 km
    expect(await readOdometer(t, 'Honda', 62_000, true)).toEqual({ miles: 62137, source: 'standard' });
  });
  it('asks a Ford engine computer, then the cluster, and points requests back at every computer', async () => {
    const t = fake({ '720:22DD01': '62DD01018F3A' }); // 102,202 km
    expect(await readOdometer(t, 'Ford', 63_000, true)).toEqual({ miles: 63505, source: 'ford' });
    expect(t.sent.at(-1)).toBe('ATSH7DF');
  });
  it('returns nothing for a car that does not say (2011 CR-V)', async () => {
    const t = fake({});
    expect(await readOdometer(t, 'Honda', 150_000, true)).toBeNull();
    expect(t.sent).toEqual(['01A6']);
  });
});
