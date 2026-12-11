import { describe, expect, it } from 'vitest';
import { gaugeContext } from './context';

const env = { car: 'Explorer', rpm: 1700, mph: 41 };

describe('gaugeContext', () => {
  it('reads battery voltage against charging range when running', () => {
    expect(gaugeContext('voltage', 14.1, env)).toMatchObject({ word: 'Charging', tone: 'ok' });
    expect(gaugeContext('voltage', 13.2, env)).toMatchObject({ word: 'A bit low', tone: 'warn' });
    expect(gaugeContext('voltage', 15.4, env)).toMatchObject({ word: 'Too high', tone: 'bad' });
    expect(gaugeContext('voltage', 12.6, { ...env, rpm: 0 })).toMatchObject({ word: 'Normal', tone: 'ok' });
  });
  it('says the transmission is warming up when cold', () => {
    const c = gaugeContext('fordTft', 118, env)!;
    expect(c).toMatchObject({ word: 'Warming up', tone: 'info' });
    expect(c.means).toContain('warming up');
    expect(gaugeContext('fordTft', 180, env)?.word).toBe('Normal');
    expect(gaugeContext('fordTft', 235, env)?.tone).toBe('bad');
  });
  it('flags a long-term fuel trim above 10% as worth watching', () => {
    const c = gaugeContext('p07', 12, env)!;
    expect(c).toMatchObject({ word: 'Watch', tone: 'warn' });
    expect(c.worry).toContain('P0171');
    expect(gaugeContext('p07', -4, env)?.word).toBe('Normal');
    expect(gaugeContext('p09', 22, env)?.tone).toBe('bad');
  });
  it('compares MPG with the usual, and says idling when stopped', () => {
    expect(gaugeContext('mpg', 23, { ...env, usualMpg: 19 })?.word).toBe('Better than usual');
    expect(gaugeContext('mpg', 18, { ...env, usualMpg: 19 })?.word).toBe('About usual');
    expect(gaugeContext('mpg', 0, { ...env, mph: 0 })?.word).toBe('Idling');
    expect(gaugeContext('mpg', 20, env)?.range).toBeUndefined();
    expect(gaugeContext('mpg', 20, { ...env, mpgEstimated: true })?.what).toContain('estimates');
  });
  it('words fuel level and load plainly', () => {
    expect(gaugeContext('fuelLevel', 53, env)).toMatchObject({ word: 'Half tank' });
    expect(gaugeContext('fuelLevel', 53, env)?.means).toBe('You have about half a tank (53%).');
    expect(gaugeContext('fuelLevel', 9, env)?.tone).toBe('warn');
    expect(gaugeContext('load', 34, env)?.means).toContain('working lightly');
    expect(gaugeContext('load', 80, env)?.means).toContain('working hard');
  });
  it('judges intake air against the outside temperature', () => {
    expect(gaugeContext('intakeTemp', 47, { ...env, outsideF: 42 })).toMatchObject({ word: 'Normal' });
    expect(gaugeContext('intakeTemp', 130, { ...env, outsideF: 42 })?.word).toBe('Hot');
  });
  it('has nothing to say about sensors it doesn’t know', () => {
    expect(gaugeContext('p33', 100, env)).toBeUndefined();
  });
});
