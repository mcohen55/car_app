// Client side of repair guides: what a guide looks like, which manual pages to send, and the call to
// the server function (api/guide.ts) that writes it.
import { db, type Vehicle } from '../db';
import { explainCode } from './obd/dtc';
import { rankPages, type SearchHit } from './manual';
import { supabase } from './supabase';

export type DiyRating = 'easy' | 'moderate' | 'advanced' | 'pro';

export interface GuideSource {
  id: string;
  kind: 'manual' | 'web' | 'video';
  title: string;
  url: string;
  page: number;
}

/** Matches GUIDE_SCHEMA in api/guide.ts. */
export interface Guide {
  title: string;
  summary: string;
  diagnosis_first: string[];
  rating: DiyRating;
  rating_reasons: string[];
  skill_factors: { tools: number; access: number; physical: number; risk: number };
  time_minutes_low: number;
  time_minutes_high: number;
  diy_cost_low: number;
  diy_cost_high: number;
  shop_cost_low: number;
  shop_cost_high: number;
  safety: string[];
  stop_and_call_a_pro_if: string[];
  tools: { name: string; note: string; special: boolean }[];
  parts: { name: string; quantity: string; part_number: string; note: string }[];
  specs: { item: string; value: string; source: string }[];
  steps: { title: string; detail: string; warning: string; tip: string; sources: string[] }[];
  check_your_work: string[];
  sources: GuideSource[];
  caveats: string;
}

export interface GuideUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  costUsd: number;
}

export type TopicKind = 'code' | 'maintenance' | 'problem';
export interface GuideTopic {
  kind: TopicKind;
  /** What the guide is about, in words ("Engine air filter", "Catalyst efficiency below threshold"). */
  text: string;
  code?: string;
  itemId?: string;
  details?: string;
}

export const RATING: Record<DiyRating, { label: string; short: string; wrenches: number; tone: string; blurb: string }> = {
  easy: { label: 'Easy DIY', short: 'Easy', wrenches: 1, tone: 'ok', blurb: 'A good first job with basic hand tools.' },
  moderate: { label: 'Moderate DIY', short: 'Moderate', wrenches: 2, tone: 'info', blurb: 'Doable with some patience and a few specific tools.' },
  advanced: { label: 'Advanced DIY', short: 'Advanced', wrenches: 3, tone: 'warn', blurb: 'For experienced DIYers with special tools.' },
  pro: { label: 'Shop recommended', short: 'Shop', wrenches: 4, tone: 'bad', blurb: 'Best left to a shop.' },
};

/** Same problem on the same car opens the saved guide instead of paying for a new one. */
export function topicKey(t: GuideTopic): string {
  if (t.kind === 'code' && t.code) return `code:${t.code.toUpperCase()}`;
  if (t.kind === 'maintenance' && t.itemId) return `item:${t.itemId}`;
  return `problem:${t.text.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/** Turn the address bar (?code=P0420, ?item=air, ?q=squeaky brakes) into a topic. */
export function topicFromParams(p: URLSearchParams, vehicle?: Vehicle): GuideTopic | undefined {
  const code = p.get('code')?.trim().toUpperCase();
  if (code) {
    const e = explainCode(code);
    // A description from another scanner (e.g. Car Scanner) beats a bare code for codes not in our list.
    const desc = p.get('desc')?.trim().slice(0, 160);
    // Extra context from a scan, such as the freeze frame readings.
    const ctx = p.get('ctx')?.trim().slice(0, 1500);
    return { kind: 'code', code, text: e.known ? e.title : desc ? `${code}: ${desc}` : `${code} (${e.system})`, ...(ctx && { details: ctx }) };
  }
  const itemId = p.get('item');
  if (itemId) {
    const item = vehicle?.schedule.find((i) => i.id === itemId);
    if (item) return { kind: 'maintenance', itemId, text: item.name, details: item.notes };
  }
  const q = p.get('q')?.trim();
  if (q) return { kind: 'problem', text: q };
  return undefined;
}

/** Words to look up in the manual for this topic, best first. */
export function searchQueries(t: GuideTopic, vehicle?: Vehicle): string[] {
  if (t.kind === 'code' && t.code) {
    const e = explainCode(t.code);
    return [t.code, ...e.searchTerms];
  }
  if (t.kind === 'maintenance') {
    const item = vehicle?.schedule.find((i) => i.id === t.itemId);
    return [...(item?.manualSearch ?? []), t.text];
  }
  return [t.text];
}

export interface Excerpt {
  page: number;
  label?: string;
  manual?: string;
  /** This device's id for the manual; not sent to the server. */
  manualId?: number;
  text: string;
}

/**
 * Pick the manual pages most worth sending: the top hits across all queries and manuals for the car,
 * plus the page after each of the two best hits, since procedures often run onto the next page.
 */
export async function findExcerpts(vehicle: Vehicle, topic: GuideTopic, max = 10): Promise<Excerpt[]> {
  const manuals = (await db.manuals.toArray()).filter((m) => m.indexed && (m.vehicleId === vehicle.id || m.id === vehicle.manualId));
  const picked: (SearchHit & { manualId: number; manual: string })[] = [];
  for (const m of manuals) {
    const pages = await db.manualPages.where('manualId').equals(m.id).toArray();
    const byPage = new Map(pages.map((p) => [p.page, p]));
    const best = new Map<number, SearchHit>();
    searchQueries(topic, vehicle).forEach((q, i) => {
      for (const h of rankPages(pages, q, 6)) {
        const score = h.score * (i === 0 ? 1.3 : 1);
        if ((best.get(h.page)?.score ?? 0) < score) best.set(h.page, { ...h, score });
      }
    });
    const ranked = [...best.values()].sort((a, b) => b.score - a.score);
    for (const h of ranked.slice(0, 2)) if (byPage.has(h.page + 1) && !best.has(h.page + 1)) ranked.push({ ...h, page: h.page + 1, score: h.score * 0.6 });
    picked.push(...ranked.map((h) => ({ ...h, manualId: m.id, manual: m.name })));
  }
  const top = picked.sort((a, b) => b.score - a.score).slice(0, max);
  const out: Excerpt[] = [];
  for (const h of top) {
    const p = await db.manualPages.where('[manualId+page]').equals([h.manualId, h.page]).first();
    if (p?.text && p.text.length > 40) out.push({ page: h.page, label: h.label, manual: h.manual, manualId: h.manualId, text: p.text.slice(0, 4000) });
  }
  return out.sort((a, b) => a.page - b.page);
}

export type GuideEvent = { type: 'status'; text: string } | { type: 'guide'; guide: Guide; usage: GuideUsage } | { type: 'error'; message: string };

/** Ask the server to write a guide. Calls onStatus as it works, resolves with the guide. */
export async function requestGuide(vehicle: Vehicle, topic: GuideTopic, excerpts: Excerpt[], onStatus: (text: string) => void, signal?: AbortSignal) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in again.');
  const res = await fetch('/api/guide', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      vehicle: { year: vehicle.year, make: vehicle.make, model: vehicle.model, trim: vehicle.trim, engine: vehicle.engine, odometer: vehicle.odometer },
      topic: { kind: topic.kind, text: topic.text, code: topic.code, details: topic.details },
      excerpts: excerpts.map(({ manualId: _m, ...e }) => e),
    }),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.message ?? `The guide service answered ${res.status}.`);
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
      const ev = JSON.parse(line) as GuideEvent;
      if (ev.type === 'status') onStatus(ev.text);
      else if (ev.type === 'error') throw new Error(ev.message);
      else return { guide: ev.guide, usage: ev.usage };
    }
    if (done) break;
  }
  throw new Error('The connection closed before the guide was finished. Please try again.');
}

export function fmtMinutes(lo: number, hi: number): string {
  hi = Math.max(lo, hi);
  if (hi < 90) return lo === hi ? `${lo} min` : `${lo}–${hi} min`;
  const h = (m: number) => String(Math.max(0.5, Math.round((m / 60) * 2) / 2));
  return h(lo) === h(hi) ? `${h(lo)} hr` : `${h(lo)}–${h(hi)} hr`;
}
export const fmtDollars = (lo: number, hi: number) => (lo === hi ? `$${lo}` : `$${lo}–${hi}`);
