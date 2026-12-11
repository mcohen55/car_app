import { describe, expect, it } from 'vitest';
import { engineLiters, fuelPlan, gallonsPerHour, mpgNow } from './fuel';

const set = (...p: string[]) => new Set(p);

describe('engineLiters', () => {
  it('reads the size from engine text', () => {
    expect(engineLiters('3.5L EcoBoost V6')).toBe(3.5);
    expect(engineLiters('2.4L I4')).toBe(2.4);
    expect(engineLiters('2.0 liter turbo')).toBe(2);
    expect(engineLiters('V6')).toBeUndefined();
    expect(engineLiters(undefined)).toBeUndefined();
  });
});

describe('fuelPlan', () => {
  it('prefers the car’s own fuel rate, then air flow', () => {
    expect(fuelPlan(set('5E', '10', '0C'), 3.5)?.source).toBe('rate');
    expect(fuelPlan(set('10', '0C'), 3.5)).toMatchObject({ source: 'maf', estimated: false });
  });
  it('estimates from engine load when there is no air flow sensor (2017 Explorer)', () => {
    expect(fuelPlan(set('0C', '0D', '0B', '0F', '43'), 3.5)).toMatchObject({ source: 'load', keys: ['p43'], estimated: true, liters: 3.5 });
  });
  it('falls back to manifold pressure', () => {
    expect(fuelPlan(set('0C', '0B', '0F'), 2.4)).toMatchObject({ source: 'map', keys: ['map', 'intakeTemp'] });
  });
  it('gives up without engine size or sensors', () => {
    expect(fuelPlan(set('0C', '43'))).toBeNull();
    expect(fuelPlan(set('0D'), 3.5)).toBeNull();
  });
});

describe('gallonsPerHour and mpgNow', () => {
  it('uses fuel rate directly', () => {
    expect(gallonsPerHour({ source: 'rate', keys: [], estimated: false }, { p5E: 3.78541 })).toBeCloseTo(1, 5);
  });
  it('turns air flow into fuel', () => {
    const gph = gallonsPerHour({ source: 'maf', keys: [], estimated: false }, { maf: 10 })!;
    expect(gph).toBeCloseTo(0.875, 2);
    expect(mpgNow(64.4, gph)).toBeCloseTo(45.7, 0);
  });
  it('gives a believable Explorer cruising figure from engine load', () => {
    const plan = fuelPlan(set('0C', '43'), 3.5)!;
    const mpg = mpgNow(66, gallonsPerHour(plan, { rpm: 1720, p43: 30 }))!; // 41 mph
    expect(mpg).toBeGreaterThan(18);
    expect(mpg).toBeLessThan(32);
  });
  it('gives a believable figure from manifold pressure', () => {
    const plan = fuelPlan(set('0C', '0B', '0F'), 2.4)!;
    const mpg = mpgNow(88, gallonsPerHour(plan, { rpm: 2000, map: 40, intakeTemp: 15 }))!; // 55 mph
    expect(mpg).toBeGreaterThan(22);
    expect(mpg).toBeLessThan(45);
  });
  it('is unknown until readings arrive, and 0 when stopped', () => {
    const plan = fuelPlan(set('0C', '43'), 3.5)!;
    expect(gallonsPerHour(plan, { rpm: 700 })).toBeNull();
    expect(mpgNow(0, gallonsPerHour(plan, { rpm: 700, p43: 18 }))).toBe(0);
    expect(mpgNow(50, null)).toBeNull();
  });
});
