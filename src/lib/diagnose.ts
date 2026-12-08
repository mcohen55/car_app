// Client side of the symptom checker: what a diagnosis looks like, what the app tells the AI about the car,
// and the calls to the server function (api/diagnose.ts).
import { db, type Vehicle } from '../db';
import type { DiyRating } from './guide';
import { supabase } from './supabase';

export interface FollowUp {
  question: string;
  why: string;
  options: string[];
  multi: boolean;
}

/** Matches QUESTIONS_SCHEMA in api/diagnose.ts. */
export interface FollowUps {
  restated: string;
  questions: FollowUp[];
}

export type Likelihood = 'high' | 'medium' | 'low';
export type SafeToDrive = 'yes' | 'caution' | 'no';

export interface Cause {
  name: string;
  likelihood: Likelihood;
  why_it_fits: string;
  known_issue: string;
  how_to_check: string[];
  fix: string;
  rating: DiyRating;
  diy_cost_low: number;
  diy_cost_high: number;
  shop_cost_low: number;
  shop_cost_high: number;
  guide_topic: string;
  sources: string[];
}

/** Matches DIAGNOSIS_SCHEMA in api/diagnose.ts. */
export interface Diagnosis {
  title: string;
  summary: string;
  safe_to_drive: SafeToDrive;
  safety_note: string;
  causes: Cause[];
  tell_your_mechanic: string;
  sources: { id: string; title: string; url: string }[];
  caveats: string;
}

export interface DiagnoseUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  costUsd: number;
}

export const LIKELIHOOD: Record<Likelihood, { label: string; tone: string; fill: number }> = {
  high: { label: 'Most likely', tone: 'bad', fill: 3 },
  medium: { label: 'Possible', tone: 'warn', fill: 2 },
  low: { label: 'Less likely', tone: '', fill: 1 },
};

export const SAFETY: Record<SafeToDrive, { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  yes: { label: 'Safe to drive', tone: 'ok' },
  caution: { label: 'Drive gently, get it checked soon', tone: 'warn' },
  no: { label: 'Stop driving until it’s checked', tone: 'bad' },
};

/** Ideas for the first box; each is a real kind of complaint a new owner has. */
export const SYMPTOM_EXAMPLES = [
  'Rattle from the left A-pillar over bumps',
  'Squeal when I first start the car',
  'Clunk from the front when I turn',
  'Grinding when I brake',
  'Steering wheel shakes at highway speed',
  'Sweet smell from the vents',
  'Car pulls to the right',
];

/** The person's answers as plain sentences; "Not sure" and skipped questions are left out. */
export function answerLines(questions: FollowUp[], picked: Record<number, string[]>, extra = ''): { question: string; answer: string }[] {
  const out = questions
    .map((q, i) => ({ question: q.question, answer: (picked[i] ?? []).filter((a) => a !== NOT_SURE).join(', ') }))
    .filter((a) => a.answer);
  if (extra.trim()) out.push({ question: 'Anything else?', answer: extra.trim() });
  return out;
}
export const NOT_SURE = 'Not sure';

/** What the app already knows about the car that helps: open trouble codes and the last few services. */
export async function carContext(vehicle: Vehicle): Promise<{ codes: string[]; recentService: string[] }> {
  const scans = await db.scans.where('vehicleId').equals(vehicle.id).reverse().sortBy('date');
  const last = scans[0];
  const codes = last && !last.cleared ? [...new Set([...last.stored, ...last.pending])] : [];
  const services = (await db.services.where('vehicleId').equals(vehicle.id).reverse().sortBy('date')).filter((s) => s.status !== 'estimate');
  const names = new Map(vehicle.schedule.map((i) => [i.id, i.name]));
  const recentService = services.slice(0, 6).map((s) => {
    const what = s.summary || s.itemIds.map((id) => names.get(id) ?? id).join(', ') || s.notes || 'Service';
    return `${s.date}${s.odometer ? ` at ${s.odometer.toLocaleString('en-US')} mi` : ''}: ${what}`.slice(0, 120);
  });
  return { codes, recentService };
}

type Event =
  | { type: 'status'; text: string }
  | { type: 'questions'; questions: FollowUps; usage: DiagnoseUsage }
  | { type: 'diagnosis'; diagnosis: Diagnosis; usage: DiagnoseUsage }
  | { type: 'error'; message: string };

async function call(body: Record<string, unknown>, onStatus: (t: string) => void, signal?: AbortSignal): Promise<Event> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in again.');
  const res = await fetch('/api/diagnose', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.message ?? `The symptom checker answered ${res.status}.`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += value;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const ev = JSON.parse(line) as Event;
      if (ev.type === 'status') onStatus(ev.text);
      else if (ev.type === 'error') throw new Error(ev.message);
      else return ev;
    }
    if (done) break;
  }
  throw new Error('The connection closed before the answer was finished. Please try again.');
}

const carOf = (v: Vehicle) => ({ year: v.year, make: v.make, model: v.model, trim: v.trim, engine: v.engine, odometer: v.odometer });

export async function requestQuestions(vehicle: Vehicle, symptom: string, signal?: AbortSignal) {
  const ev = await call({ step: 'questions', vehicle: carOf(vehicle), symptom, context: await carContext(vehicle) }, () => {}, signal);
  if (ev.type !== 'questions') throw new Error('Unexpected answer from the symptom checker.');
  return ev;
}

export async function requestDiagnosis(
  vehicle: Vehicle,
  symptom: string,
  answers: { question: string; answer: string }[],
  onStatus: (t: string) => void,
  signal?: AbortSignal,
) {
  const ev = await call({ step: 'diagnose', vehicle: carOf(vehicle), symptom, answers, context: await carContext(vehicle) }, onStatus, signal);
  if (ev.type !== 'diagnosis') throw new Error('Unexpected answer from the symptom checker.');
  return ev;
}
