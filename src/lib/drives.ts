import type { Trip } from '../db';
import { fmtDuration } from './carscanner';

export const driveWhen = (t: Trip, long = false) =>
  new Date(t.startedAt).toLocaleString('en-US', long ? { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const driveSummary = (t: Trip) =>
  [`${t.miles.toFixed(1)} mi`, t.durationSec ? fmtDuration(t.durationSec) : '', t.avgMpg ? `${t.avgMpg} mpg` : ''].filter(Boolean).join(' · ');
