// Recording a live drive: every sensor reading, then the same recording a Car Scanner import produces.

import { buildTrip, type Track } from '../carscanner';
import { PID_BY_KEY } from './pids';

/** Raw readings for the drive being recorded, keyed by sensor. Times are seconds since the drive started. */
export type RawLog = Map<string, { t: number[]; v: number[] }>;
export const logPoint = (log: RawLog, key: string, t: number, v: number) => {
  let tr = log.get(key);
  if (!tr) log.set(key, (tr = { t: [], v: [] }));
  tr.t.push(t);
  tr.v.push(v);
};

/** Turn the raw log into the same recording a Car Scanner import gets: every sensor, graphs, and a summary. */
export function recordingFromLog(log: RawLog) {
  const tracks: Track[] = [];
  for (const [key, tr] of log) {
    if (!tr.v.length) continue;
    const def = PID_BY_KEY[key];
    const label = def ? def.label : key === 'mpg' ? 'Instant fuel economy' : key === 'lat' ? 'Latitude' : key === 'lon' ? 'Longitude' : key;
    const unit = def ? def.unit : key === 'mpg' ? 'mpg' : '°';
    tracks.push({ label, unit, t: tr.t, v: tr.v });
  }
  return tracks.length ? buildTrip(tracks, undefined, 'rows') : undefined;
}

