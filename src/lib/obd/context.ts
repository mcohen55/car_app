// What a live reading means, for a driver who isn't a mechanic: a one-word status, where it sits against the
// normal range, and a short explanation. Values come in US units (°F, V, %, mpg, psi), as the Drive screen shows them.

import { DEFAULT_ALERTS, type AlertSettings } from './alerts';

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'plain';

export interface GaugeRange {
  /** Ends of the bar. */
  min: number;
  max: number;
  /** The normal zone, shown green. */
  lo: number;
  hi: number;
  /** From here up is shown red (too high). */
  red?: number;
  /** Short caption under the bar, e.g. "Normal 13.5–14.7 V". */
  caption: string;
}

export interface GaugeContext {
  word?: string;
  tone: Tone;
  range?: GaugeRange;
  /** What the sensor is. */
  what: string;
  /** What this reading means for this car right now. */
  means: string;
  /** When to do something about it. */
  worry: string;
}

export interface ContextEnv {
  /** Short car name for sentences, e.g. "Explorer". */
  car: string;
  /** Engine speed, to tell running from off. */
  rpm?: number | null;
  /** Vehicle speed, mph. */
  mph?: number | null;
  /** Outside temperature, °F, when the car sends it. */
  outsideF?: number | null;
  /** This car's usual MPG from saved drives. */
  usualMpg?: number;
  /** True when MPG is estimated from other sensors. */
  mpgEstimated?: boolean;
  alerts?: Partial<AlertSettings>;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r0 = (n: number) => Math.round(n);

function trim(value: number, longTerm: boolean, env: ContextEnv): GaugeContext {
  const a = Math.abs(value);
  const dir = value >= 0 ? 'adding' : 'taking away';
  const tone: Tone = a <= 10 ? 'ok' : a <= 20 ? 'warn' : 'bad';
  const word = a <= 10 ? 'Normal' : a <= 20 ? 'Watch' : 'Check';
  const lean = value > 0;
  return {
    word,
    tone,
    range: { min: -25, max: 25, lo: -10, hi: 10, caption: 'Normal −10 to +10%' },
    what: longTerm
      ? 'How much the engine has learned to adjust its fuel to keep the air and fuel mix right. Near zero means it needs no help.'
      : 'The engine’s second-by-second fuel adjustment. It swings up and down constantly; the long-term trim is the one to judge by.',
    means: !longTerm
      ? `Your ${env.car} is ${dir} about ${r0(a)}% fuel this moment. Quick swings are normal.`
      : a <= 10
        ? `Your ${env.car} is ${dir} about ${r0(a)}% fuel, which is normal.`
        : lean
          ? `Your ${env.car} is adding about ${r0(a)}% extra fuel. That often points to a small air leak or a sensor that’s slightly off.${a <= 20 ? ' It isn’t urgent.' : ''}`
          : `Your ${env.car} is cutting about ${r0(a)}% fuel. That can mean a leaking injector or a sensor that’s slightly off.${a <= 20 ? ' It isn’t urgent.' : ''}`,
    worry: longTerm
      ? `Above about 20% either way, or with a check-engine light (codes ${lean ? 'P0171 or P0174' : 'P0172 or P0175'}). Then have it checked.`
      : 'Only if the long-term trim is also high.',
  };
}

function temp(value: number, lo: number, hi: number, red: number, warmWord: string, what: string, name: string, env: ContextEnv, warmUp: string): GaugeContext {
  const tone: Tone = value >= red ? 'bad' : value > hi ? 'warn' : value < lo ? 'info' : 'ok';
  const word = value >= red ? 'Too hot' : value > hi ? 'Hot' : value < lo ? warmWord : 'Normal';
  return {
    word,
    tone,
    range: { min: 40, max: red + 40, lo, hi, red, caption: `Normal ${lo}–${hi}°F` },
    what,
    means:
      value < lo
        ? `At ${r0(value)}°F your ${env.car}’s ${name} is still warming up. ${warmUp}`
        : value <= hi
          ? `At ${r0(value)}°F your ${env.car}’s ${name} is at normal temperature.`
          : value < red
            ? `At ${r0(value)}°F your ${env.car}’s ${name} is running hot. That’s normal for a short while when towing, climbing or in stop-and-go heat.`
            : `At ${r0(value)}°F your ${env.car}’s ${name} is too hot.`,
    worry: `Above ${red}°F, the app warns you. Ease off, and if it stays there, pull over and let it cool.`,
  };
}

/** Context for one gauge, or undefined for sensors with no plain-English meaning yet. */
export function gaugeContext(key: string, value: number, env: ContextEnv): GaugeContext | undefined {
  const al = { ...DEFAULT_ALERTS, ...env.alerts };
  const running = (env.rpm ?? 0) > 400;
  switch (key) {
    case 'mpg': {
      const u = env.usualMpg;
      const stopped = (env.mph ?? 0) < 1;
      const est = env.mpgEstimated ? ' Your car doesn’t report its fuel use, so WrenchRookie estimates it from how hard the engine is working; treat it as a guide.' : '';
      const word = stopped ? 'Idling' : u ? (value >= u * 1.1 ? 'Better than usual' : value >= u * 0.85 ? 'About usual' : 'Using more fuel') : undefined;
      const tone: Tone = !stopped && u && value >= u * 0.85 ? 'ok' : 'plain';
      return {
        word,
        tone,
        range: u ? { min: 0, max: Math.max(u * 2, value), lo: r1(u * 0.85), hi: r1(u * 1.15), caption: `Your usual ${u} mpg` } : undefined,
        what: `Miles per gallon this second.${est}`,
        means: stopped
          ? 'You’re stopped, so the engine uses fuel without going anywhere. That’s why it reads 0.'
          : `Right now you’re getting ${r1(value)} mpg${u ? `, against your usual ${u}` : ''}. It jumps around: it climbs when you coast and drops when you speed up. The Average under This drive is the one to judge by.`,
        worry: 'Never on its own. If your drives keep averaging well below usual, your car’s Drives page points it out.',
      };
    }
    case 'voltage': {
      if (!running) {
        const tone: Tone = value >= 12.4 ? 'ok' : value >= 12 ? 'warn' : 'bad';
        return {
          word: value >= 12.4 ? 'Normal' : value >= 12 ? 'A bit low' : 'Low',
          tone,
          range: { min: 11, max: 16, lo: 12.4, hi: 12.8, red: al.voltsHigh, caption: 'Engine off: normal 12.4–12.8 V' },
          what: 'The voltage of your car’s electrical system. With the engine off, this is the battery on its own.',
          means: value >= 12.4 ? `With the engine off, ${r1(value)} V means a well-charged battery.` : `With the engine off, ${r1(value)} V means the battery is low. A drive should recharge it.`,
          worry: 'Below 12 V with the engine off, or if the car is slow to start. Have the battery tested (most parts stores do it free).',
        };
      }
      const tone: Tone = value >= al.voltsHigh || value < 12.8 ? 'bad' : value > 14.8 || value < 13.5 ? 'warn' : 'ok';
      return {
        word: value >= al.voltsHigh ? 'Too high' : value > 14.8 ? 'A bit high' : value < 12.8 ? 'Not charging' : value < 13.5 ? 'A bit low' : 'Charging',
        tone,
        range: { min: 11, max: 16, lo: 13.5, hi: 14.8, red: al.voltsHigh, caption: 'Normal 13.5–14.8 V' },
        what: 'The voltage of your car’s electrical system. With the engine running, the alternator should hold it around 14 volts to charge the battery.',
        means:
          tone === 'ok'
            ? `${r1(value)} V means the alternator is charging the battery normally.`
            : value < 13.5
              ? `${r1(value)} V is low for a running engine. The battery may not be charging fully. It can dip briefly with lights, heat and wipers all on.`
              : `${r1(value)} V is high. The alternator may be overcharging, which can wear out the battery.`,
        worry: `Below ${al.voltsLow} V or above ${al.voltsHigh} V for more than a few seconds, the app warns you. Have the charging system checked.`,
      };
    }
    case 'load':
    case 'p43': {
      const word = value < 40 ? 'Light' : value < 75 ? 'Moderate' : 'Heavy';
      return {
        word,
        tone: 'plain',
        range: key === 'load' ? { min: 0, max: 100, lo: 15, hi: 60, caption: 'Cruising 15–60%' } : undefined,
        what: 'How hard the engine is working, compared with the most it could do right now.',
        means: `At ${r0(value)}% your ${env.car}’s engine is working ${{ Light: 'lightly', Moderate: 'moderately', Heavy: 'hard' }[word]}. ${word === 'Heavy' ? 'That’s normal when speeding up, climbing or towing.' : 'That’s normal for steady driving.'}`,
        worry: 'Not on its own. High load while just cruising on the flat, with poor power, is worth a check.',
      };
    }
    case 'throttle':
      return {
        word: value < 25 ? 'Light' : value < 60 ? 'Medium' : 'Hard',
        tone: 'plain',
        range: { min: 0, max: 100, lo: 10, hi: 40, caption: 'Gentle driving 10–40%' },
        what: 'How far open the valve that lets air into the engine is. It follows your foot on the gas. Many cars read about 12–17% with your foot off.',
        means: value < 25 ? 'You’re light on the gas. That’s gentle, fuel-saving driving.' : value < 60 ? 'You’re asking for a fair bit of power.' : 'You’re pressing hard on the gas.',
        worry: 'Not on its own. It only shows what your foot is doing.',
      };
    case 'fuelLevel': {
      const word = value >= 88 ? 'Full' : value >= 63 ? '¾ tank' : value >= 38 ? 'Half tank' : value >= 15 ? '¼ tank' : 'Low';
      return {
        word,
        tone: value < 15 ? 'warn' : 'plain',
        range: { min: 0, max: 100, lo: 15, hi: 100, caption: 'Fill up below 15%' },
        what: 'How full the fuel tank is.',
        means: value < 15 ? 'Fuel is low. Fill up soon.' : `You have about ${({ Full: 'a full tank', '¾ tank': 'three-quarters of a tank', 'Half tank': 'half a tank', '¼ tank': 'a quarter of a tank', Low: 'very little' } as Record<string, string>)[word]} (${r0(value)}%).`,
        worry: 'Below about 15%. Running nearly empty often can wear out the fuel pump.',
      };
    }
    case 'intakeTemp': {
      const out = env.outsideF;
      const lo = out != null ? r0(out - 5) : 30;
      const hi = out != null ? r0(out + 40) : 120;
      const hot = value > hi + 30;
      return {
        word: hot ? 'Hot' : 'Normal',
        tone: hot ? 'warn' : 'ok',
        range: { min: Math.min(0, lo - 10), max: Math.max(180, value), lo, hi, caption: out != null ? `Outside ${r0(out)}°F to +40°F` : 'Normal 30–120°F' },
        what: 'The temperature of the air going into the engine. It should be close to the outside temperature, a bit warmer in traffic or after a stop.',
        means: out != null ? `${r0(value)}°F, against ${r0(out)}°F outside. ${hot ? 'That’s quite warm; it happens in traffic or right after a stop.' : 'That’s normal.'}` : `${r0(value)}°F. ${hot ? 'That’s quite warm.' : 'That’s normal.'}`,
        worry: 'Only if it stays very hot while you’re moving. Hot intake air costs a little power and fuel.',
      };
    }
    case 'oilTemp':
      return temp(value, 200, 250, al.oilF, 'Warming up', 'The temperature of the engine oil. Oil warms up more slowly than the coolant.', 'oil', env, 'Go easy on hard acceleration until it’s warm.');
    case 'fordTft':
      return temp(value, 160, 200, al.transF, 'Warming up', 'The temperature of the transmission fluid. It warms up more slowly than the engine, often 15 minutes or more.', 'transmission', env, 'That’s normal for the first 15 minutes or so, and longer in cold weather.');
    case 'coolant':
      return temp(value, 195, 220, al.coolantF, 'Warming up', 'The temperature of the engine’s coolant, the main gauge of engine heat.', 'engine', env, 'That’s normal for the first few minutes.');
    case 'p06':
    case 'p08':
      return trim(value, false, env);
    case 'p07':
    case 'p09':
      return trim(value, true, env);
    default:
      return undefined;
  }
}
