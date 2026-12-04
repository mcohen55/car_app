// Client side of "Ask about your car": find the manual pages for a question, call the server
// function (api/ask.ts) that writes the answer, and save it.
import { db, type Vehicle } from '../db';
import { findPages, type Excerpt } from './guide';
import { preparePageImages } from './pageImages';
import { supabase } from './supabase';

export interface AnswerSource {
  id: string;
  kind: 'manual' | 'web' | 'video';
  title: string;
  url: string;
  page: number;
}

/** Matches ANSWER_SCHEMA in api/ask.ts. */
export interface Answer {
  headline: string;
  details: string[];
  facts: { label: string; value: string; source: string }[];
  steps: string[];
  caution: string;
  confidence: 'high' | 'medium' | 'low';
  confidence_note: string;
  guide_topic: string;
  follow_ups: string[];
  sources: AnswerSource[];
}

export interface AskUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  costUsd: number;
}

const vehiclePayload = (v: Vehicle) => ({ year: v.year, make: v.make, model: v.model, trim: v.trim, engine: v.engine, odometer: v.odometer });

async function token(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const t = data.session?.access_token;
  if (!t) throw new Error('Please sign in again.');
  return t;
}

/** Ask the server for manual search words. Never fails: falls back to the question's own words. */
export async function requestTerms(vehicle: Vehicle, question: string, signal?: AbortSignal): Promise<{ terms: string[]; costUsd: number }> {
  try {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await token()}` },
      body: JSON.stringify({ step: 'terms', vehicle: vehiclePayload(vehicle), question }),
      signal,
    });
    if (!res.ok) return { terms: [], costUsd: 0 };
    const j = (await res.json()) as { terms?: string[]; costUsd?: number };
    return { terms: Array.isArray(j.terms) ? j.terms : [], costUsd: j.costUsd ?? 0 };
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return { terms: [], costUsd: 0 };
  }
}

/** Manual pages to send with the question: the search words first, then the question itself. */
export function findAskPages(vehicle: Vehicle, question: string, terms: string[]): Promise<Excerpt[]> {
  return findPages(vehicle, [...terms, question], 8, 3500);
}

export type AskEvent = { type: 'status'; text: string } | { type: 'answer'; answer: Answer; usage: AskUsage } | { type: 'error'; message: string };

export async function requestAnswer(vehicle: Vehicle, question: string, excerpts: Excerpt[], onStatus: (text: string) => void, signal?: AbortSignal) {
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await token()}` },
    body: JSON.stringify({ step: 'answer', vehicle: vehiclePayload(vehicle), question, excerpts: excerpts.map(({ manualId: _m, ...e }) => e) }),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.message ?? `The answer service answered ${res.status}.`);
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
      const ev = JSON.parse(line) as AskEvent;
      if (ev.type === 'status') onStatus(ev.text);
      else if (ev.type === 'error') throw new Error(ev.message);
      else return { answer: ev.answer, usage: ev.usage };
    }
    if (done) break;
  }
  throw new Error('The connection closed before the answer was finished. Please try again.');
}

/** The whole flow: search words, manual pages, answer, save. Resolves with the saved answer's id. */
export async function ask(vehicle: Vehicle, question: string, onStatus: (text: string) => void, signal?: AbortSignal): Promise<number> {
  onStatus('Working out what to look for');
  const { terms, costUsd: termsCost } = await requestTerms(vehicle, question, signal);
  onStatus('Searching your manual');
  const excerpts = await findAskPages(vehicle, question, terms);
  const { answer, usage } = await requestAnswer(vehicle, question, excerpts, onStatus, signal);

  // Keep only the pages the answer actually cites, and remember which manual each came from.
  const cited = new Set(answer.sources.filter((s) => s.kind === 'manual').map((s) => s.page));
  const manualFor: Record<number, string> = {};
  for (const e of excerpts) {
    if (!cited.has(e.page) || !e.manualId) continue;
    const uid = (await db.manuals.get(e.manualId))?.uid;
    if (uid) manualFor[e.page] = uid;
  }
  const id = (await db.answers.add({
    vehicleId: vehicle.id,
    question,
    answer,
    usage: { ...usage, costUsd: Math.round((usage.costUsd + termsCost) * 1000) / 1000 },
    manualFor,
    createdAt: new Date().toISOString(),
  } as never)) as number;

  // Draw the cited pages while the PDF is here, so the phone can show them too.
  const byManual = new Map<number, number[]>();
  excerpts.forEach((e) => cited.has(e.page) && e.manualId && byManual.set(e.manualId, [...(byManual.get(e.manualId) ?? []), e.page]));
  byManual.forEach((pages, m) => void preparePageImages(m, pages));
  return id;
}

/** Split "text [m212] more [w1]" into text and citation pieces for display. */
export function splitCitations(text: string): ({ text: string } | { cite: string })[] {
  const out: ({ text: string } | { cite: string })[] = [];
  const re = /\[((?:[mw]\d+)(?:\s*,\s*[mw]\d+)*)\]/g;
  let last = 0;
  for (let m; (m = re.exec(text)); ) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    for (const id of m[1].split(/\s*,\s*/)) out.push({ cite: id });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export const fmtCost = (usd: number) => (usd < 0.995 ? `${Math.max(1, Math.round(usd * 100))}¢` : `$${usd.toFixed(2)}`);
