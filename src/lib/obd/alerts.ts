// Warning alerts while driving: a sound and a red banner when a reading stays past a limit.

import { toUsUnits } from '../carscanner';
import type { PidDef } from './pids';

export interface AlertSettings {
  on: boolean;
  sound: boolean;
  /** Coolant at or above this (°F). Most engines run 195–220°F. */
  coolantF: number;
  /** Oil at or above this (°F). */
  oilF: number;
  /** Transmission fluid at or above this (°F), on cars that report it. Fluid wears out fast above about 230°F. */
  transF: number;
  /** Battery voltage below this with the engine running. Normal charging is 13.5–14.8 V. */
  voltsLow: number;
  /** Battery voltage above this means the alternator may be overcharging. */
  voltsHigh: number;
}

export const DEFAULT_ALERTS: AlertSettings = { on: true, sound: true, coolantF: 230, oilF: 270, transF: 230, voltsLow: 12.6, voltsHigh: 15.2 };

export interface ActiveAlert {
  id: 'coolant' | 'oil' | 'trans' | 'voltsLow' | 'voltsHigh';
  title: string;
  detail: string;
}

/** Live readings in the car's own units (°C, V, rpm), as the adapter sends them. */
export interface AlertInput {
  coolant?: number | null;
  oilTemp?: number | null;
  transTemp?: number | null;
  voltage?: number | null;
  rpm?: number | null;
  /** Seconds the engine has been running in this session. */
  runningSec: number;
}

const f = (c: number) => Math.round(c * 1.8 + 32);

/** Which limits are crossed right now (no debounce; see AlertWatcher). */
export function crossedLimits(r: AlertInput, s: AlertSettings): ActiveAlert[] {
  if (!s.on) return [];
  const out: ActiveAlert[] = [];
  if (r.coolant != null && f(r.coolant) >= s.coolantF)
    out.push({ id: 'coolant', title: `Engine hot: ${f(r.coolant)}°F`, detail: 'Coolant is above your limit. Ease off, turn the heater to full hot to shed heat, and pull over safely if it keeps rising. Check the coolant level only once the engine is cold.' });
  if (r.oilTemp != null && f(r.oilTemp) >= s.oilF)
    out.push({ id: 'oil', title: `Oil hot: ${f(r.oilTemp)}°F`, detail: 'Oil is above your limit. Ease off the throttle and let it cool; sustained heat breaks oil down fast.' });
  if (r.transTemp != null && f(r.transTemp) >= s.transF)
    out.push({ id: 'trans', title: `Transmission hot: ${f(r.transTemp)}°F`, detail: 'Transmission fluid is above your limit. Ease off, avoid towing or steep climbs, and let it cool at a steady cruise. Heat this high wears the fluid out fast.' });
  const running = (r.rpm ?? 0) > 500 && r.runningSec >= 20;
  if (running && r.voltage != null && r.voltage > 9 && r.voltage < s.voltsLow)
    out.push({ id: 'voltsLow', title: `Low charging voltage: ${r.voltage.toFixed(1)} V`, detail: 'With the engine running it should be 13.5–14.8 V. The alternator or battery may be failing. Turn off accessories you don’t need and avoid shutting the engine off far from home.' });
  if (running && r.voltage != null && r.voltage > s.voltsHigh)
    out.push({ id: 'voltsHigh', title: `High charging voltage: ${r.voltage.toFixed(1)} V`, detail: 'Above about 15 V the alternator may be overcharging, which can damage the battery and electronics. Have the charging system checked soon.' });
  return out;
}

/** Raises an alert only after it has held for `holdMs`, and clears it after it has been gone that long. */
export class AlertWatcher {
  private since = new Map<string, number>();
  private gone = new Map<string, number>();
  active: ActiveAlert[] = [];
  private holdMs: number;
  constructor(holdMs = 5000) {
    this.holdMs = holdMs;
  }

  /** Returns the alerts that just started (to sound once). */
  update(now: ActiveAlert[], t: number): ActiveAlert[] {
    const started: ActiveAlert[] = [];
    const ids = new Set(now.map((a) => a.id));
    for (const a of now) {
      if (!this.since.has(a.id)) this.since.set(a.id, t);
      this.gone.delete(a.id);
      const i = this.active.findIndex((x) => x.id === a.id);
      if (i >= 0) this.active[i] = a;
      else if (t - this.since.get(a.id)! >= this.holdMs) {
        this.active.push(a);
        started.push(a);
      }
    }
    for (const a of [...this.active]) {
      if (ids.has(a.id)) continue;
      if (!this.gone.has(a.id)) this.gone.set(a.id, t);
      if (t - this.gone.get(a.id)! >= this.holdMs) {
        this.active = this.active.filter((x) => x.id !== a.id);
        this.since.delete(a.id);
        this.gone.delete(a.id);
      }
    }
    for (const id of [...this.since.keys()]) if (!ids.has(id as ActiveAlert['id']) && !this.active.some((a) => a.id === id)) this.since.delete(id);
    return started;
  }
}

/** A short two-tone beep. The AudioContext must be created from a tap (iPhone rule), so it's passed in. */
export function beep(ctx: AudioContext | undefined) {
  if (!ctx) return;
  try {
    void ctx.resume();
    [0, 0.28].forEach((at, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i ? 660 : 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.24);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 0.25);
    });
  } catch {
    /* no sound is fine */
  }
}

/** A reading in US units for display: { value, unit }. */
export function usReading(def: PidDef, v: number): { value: number; unit: string } {
  const c = toUsUnits(def.unit);
  const y = c.f(v);
  return { value: y ?? v, unit: c.unit };
}
