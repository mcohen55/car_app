// Writes a step-by-step DIY repair guide for one car and one problem.
// Runs on Vercel as a server function so the Anthropic API key never reaches the browser.
//
// Request (POST, JSON, with the signed-in person's Supabase access token as a Bearer token):
//   { vehicle, topic, excerpts }   see GuideRequest below
// Response: newline-delimited JSON events, so the app can show progress while the guide is written:
//   {"type":"status","text":"Searching the web: ..."}
//   {"type":"guide","guide":{...},"usage":{...}}
//   {"type":"error","message":"..."}
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';

export const MODEL = 'claude-opus-5-5';
// Published per-token prices for the model above (USD per million tokens) and per web search.
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2, search: 0.01 };

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://temgmbpeyhbsvysoncuk.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY ?? 'sb_publishable_DwH92ZWY_-NDYpf1DOEdEg_w5RZIp0l';

export interface GuideRequest {
  vehicle: { year: number; make: string; model: string; trim?: string; engine?: string; odometer?: number };
  topic: { kind: 'code' | 'maintenance' | 'problem'; text: string; code?: string; details?: string };
  excerpts: { page: number; label?: string; manual?: string; text: string }[];
}

const LIMITS = { excerpts: 14, excerptChars: 4000, text: 600, details: 2000 };

/** Check and trim what the browser sent. Returns an error message for bad input. */
export function cleanRequest(body: unknown): GuideRequest | string {
  const b = body as Partial<GuideRequest> | null;
  const v = b?.vehicle;
  const t = b?.topic;
  if (!v || typeof v.year !== 'number' || typeof v.make !== 'string' || typeof v.model !== 'string') return 'Missing vehicle';
  if (!t || typeof t.text !== 'string' || !t.text.trim() || !['code', 'maintenance', 'problem'].includes(t.kind as string)) return 'Missing problem';
  const str = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : undefined);
  return {
    vehicle: {
      year: v.year,
      make: v.make.slice(0, 40),
      model: v.model.slice(0, 40),
      trim: str(v.trim, 40),
      engine: str(v.engine, 60),
      odometer: typeof v.odometer === 'number' ? Math.round(v.odometer) : undefined,
    },
    topic: { kind: t.kind!, text: t.text.trim().slice(0, LIMITS.text), code: str(t.code, 8), details: str(t.details, LIMITS.details) },
    excerpts: (Array.isArray(b?.excerpts) ? b.excerpts : [])
      .filter((e) => e && typeof e.page === 'number' && typeof e.text === 'string')
      .slice(0, LIMITS.excerpts)
      .map((e) => ({ page: e.page, label: str(e.label, 12), manual: str(e.manual, 120), text: e.text.slice(0, LIMITS.excerptChars) })),
  };
}

// ---------- the guide's shape (strict: every field required; "" or [] when there's nothing) ----------
const str = { type: 'string' } as const;
const strList = { type: 'array', items: str } as const;
const obj = (properties: Record<string, unknown>) => ({ type: 'object' as const, properties, required: Object.keys(properties), additionalProperties: false });

export const GUIDE_SCHEMA = obj({
  title: { ...str, description: 'Short task name, e.g. "Replace the front brake pads"' },
  summary: { ...str, description: 'Two or three plain sentences: what is likely wrong and what this job fixes.' },
  diagnosis_first: { ...strList, description: 'Quick checks to confirm this is the right fix before buying parts. Empty if not applicable.' },
  rating: {
    type: 'string',
    enum: ['easy', 'moderate', 'advanced', 'pro'],
    description: 'easy = a first-timer with basic hand tools; moderate = some experience, a few special tools; advanced = experienced DIYer, special tools, lifting or disassembly; pro = needs a shop (lift, scan-tool programming, high pressure, airbags, refrigerant, or a mistake is dangerous or very costly).',
  },
  rating_reasons: { ...strList, description: '2 to 4 short reasons for the rating, in plain words.' },
  skill_factors: obj({
    tools: { type: 'integer', description: '1 (basic hand tools) to 5 (shop-only equipment)' },
    access: { type: 'integer', description: '1 (easy to reach) to 5 (major disassembly)' },
    physical: { type: 'integer', description: '1 (light) to 5 (heavy lifting, under the car)' },
    risk: { type: 'integer', description: '1 (hard to get wrong) to 5 (a mistake is dangerous or expensive)' },
  }),
  time_minutes_low: { type: 'integer' },
  time_minutes_high: { type: 'integer' },
  diy_cost_low: { type: 'integer', description: 'Parts cost in US dollars' },
  diy_cost_high: { type: 'integer' },
  shop_cost_low: { type: 'integer', description: 'Typical independent-shop price, parts and labor, US dollars' },
  shop_cost_high: { type: 'integer' },
  safety: { ...strList, description: 'Safety steps before starting (jack stands, battery, hot engine, eye protection...).' },
  stop_and_call_a_pro_if: { ...strList, description: 'Specific situations where the person should stop and get help.' },
  tools: { type: 'array', items: obj({ name: str, note: { ...str, description: 'Size or spec, or why it is needed; "" if none' }, special: { type: 'boolean', description: 'true if most people would need to buy or borrow it' } }) },
  parts: { type: 'array', items: obj({ name: str, quantity: str, part_number: { ...str, description: 'OEM or common aftermarket number if known from sources, else ""' }, note: str }) },
  specs: { type: 'array', description: 'Torque values, fluid types and capacities, gaps. Only values found in the sources.', items: obj({ item: str, value: { ...str, description: 'Keep it short: the number and unit, e.g. "18 lb·ft" or "5W-30, 5.7 qt". Put advice in a step instead.' }, source: { ...str, description: 'id of the source it came from' } }) },
  steps: {
    type: 'array',
    items: obj({
      title: { ...str, description: 'Short instruction, verb first' },
      detail: { ...str, description: 'What to do and what it should look like, for someone who has never done it.' },
      warning: { ...str, description: 'Safety or damage warning for this step, or ""' },
      tip: { ...str, description: 'Helpful trick, or ""' },
      sources: { ...strList, description: 'ids of sources this step is based on' },
    }),
  },
  check_your_work: { ...strList, description: 'How to confirm the repair worked (test drive, clear codes, check for leaks...).' },
  sources: {
    type: 'array',
    items: obj({
      id: { ...str, description: 'Short id like "m1" for manual pages or "w1" for web pages' },
      kind: { type: 'string', enum: ['manual', 'web', 'video'] },
      title: str,
      url: { ...str, description: 'Web address, or "" for manual pages' },
      page: { type: 'integer', description: 'PDF page number for manual sources, 0 for web' },
    }),
  },
  caveats: { ...str, description: 'Anything uncertain, e.g. the manual did not cover this model year. "" if none.' },
});

const SYSTEM = `You write car repair guides for people who have never worked on a car. They will follow your steps with their own hands, so be accurate, concrete and safe.

How to work:
1. Read the owner's manual excerpts you are given. They are from this person's own manuals and are the most reliable source for this exact car. Cite them by page.
2. Use web search to fill gaps: the procedure for this exact year, make, model and engine, torque specs, part numbers, common mistakes, and a good how-to video if one exists. Prefer repair-information sites, parts retailers and well-known enthusiast forums and channels. Use at most 5 searches.
3. Call submit_guide once with the finished guide. Do not write the guide as plain text.

Writing rules:
- Plain words. Name every part the first time you mention it and say where it is ("the air filter box, the black plastic box on the driver's side").
- One action per step. Say what it should look or feel like when done right.
- Only give torque values, capacities and part numbers that appear in a source, and cite it. If you could not find one, say "check the manual" rather than guessing.
- Rate honestly. If the job involves airbags, fuel lines under pressure, A/C refrigerant, brake hydraulics bleeding with ABS modules, transmission internals, module programming, or lifting the car without a proper jack and stands, lean toward "advanced" or "pro" and say why.
- If the problem is a trouble code, start with diagnosis_first: cheap checks that confirm the cause before buying parts.
- Never tell someone to bypass a safety system.`;

const SUBMIT_TOOL: Anthropic.Beta.BetaTool = {
  name: 'submit_guide',
  description: 'Submit the finished repair guide. Call exactly once, after any web searches.',
  strict: true,
  input_schema: GUIDE_SCHEMA,
};

export function buildPrompt(r: GuideRequest): string {
  const v = r.vehicle;
  const car = [v.year, v.make, v.model, v.trim, v.engine && `(${v.engine})`].filter(Boolean).join(' ');
  const what =
    r.topic.kind === 'code'
      ? `Trouble code ${r.topic.code ?? ''}: ${r.topic.text}`
      : r.topic.kind === 'maintenance'
        ? `Scheduled maintenance: ${r.topic.text}`
        : `Problem described by the owner: "${r.topic.text}"`;
  const excerpts = r.excerpts.length
    ? r.excerpts
        .map((e) => `<manual_page id="m${e.page}" page="${e.page}"${e.label ? ` printed="${e.label}"` : ''}${e.manual ? ` manual="${e.manual}"` : ''}>\n${e.text}\n</manual_page>`)
        .join('\n\n')
    : '(No manual pages matched. Rely on web sources and say so in caveats.)';
  return `Car: ${car}${v.odometer ? `, ${v.odometer.toLocaleString('en-US')} miles` : ''}
${what}${r.topic.details ? `\nMore detail: ${r.topic.details}` : ''}

Pages from the owner's manuals that matched (manual sources use id "m" + page number, and page = that number):
${excerpts}

Write the guide now.`;
}

export interface GuideUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  costUsd: number;
}

export function costOf(u: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null; server_tool_use?: { web_search_requests?: number } | null }): number {
  const m = 1_000_000;
  return (
    (u.input_tokens * PRICE.input) / m +
    (u.output_tokens * PRICE.output) / m +
    ((u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) / m +
    ((u.cache_read_input_tokens ?? 0) * PRICE.cacheRead) / m +
    (u.server_tool_use?.web_search_requests ?? 0) * PRICE.search
  );
}

/** Only these accounts may spend money on guides. Comma-separated emails in GUIDE_ALLOWED_EMAILS. */
export function isAllowed(email: string | undefined, list = process.env.GUIDE_ALLOWED_EMAILS ?? ''): boolean {
  const allowed = list.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !!email && allowed.includes(email.toLowerCase());
}

type Emit = (event: Record<string, unknown>) => void;

/** Talks to Claude: lets it search the web, then collects the submit_guide call. */
export async function writeGuide(client: Anthropic, req: GuideRequest, emit: Emit) {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: buildPrompt(req) }];
  const total = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: 0 } };
  emit({ type: 'status', text: req.excerpts.length ? `Reading ${req.excerpts.length} pages from your manual` : 'No manual pages matched; using web sources' });

  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      system: SYSTEM,
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }, SUBMIT_TOOL],
      messages,
    });
    stream.on('contentBlock', (block) => {
      if (block.type === 'server_tool_use' && block.name === 'web_search') {
        const q = (block.input as { query?: string })?.query;
        if (q) emit({ type: 'status', text: `Searching the web: ${q}` });
      }
      if (block.type === 'tool_use' && block.name === 'submit_guide') emit({ type: 'status', text: 'Putting the steps together' });
    });
    const msg = await stream.finalMessage();
    const u = msg.usage;
    total.input_tokens += u.input_tokens;
    total.output_tokens += u.output_tokens;
    total.cache_creation_input_tokens += u.cache_creation_input_tokens ?? 0;
    total.cache_read_input_tokens += u.cache_read_input_tokens ?? 0;
    total.server_tool_use.web_search_requests += u.server_tool_use?.web_search_requests ?? 0;

    if (msg.stop_reason === 'refusal') throw new Error('The AI declined to write this guide. Try describing the problem differently.');
    const submit = msg.content.find((b) => b.type === 'tool_use' && b.name === 'submit_guide');
    if (submit && submit.type === 'tool_use') {
      const usage: GuideUsage = {
        model: msg.model,
        inputTokens: total.input_tokens + total.cache_read_input_tokens + total.cache_creation_input_tokens,
        outputTokens: total.output_tokens,
        searches: total.server_tool_use.web_search_requests,
        costUsd: Math.round(costOf(total) * 1000) / 1000,
      };
      return { guide: submit.input, usage };
    }
    if (msg.stop_reason === 'max_tokens') throw new Error('The guide came out too long. Try a narrower problem.');
    messages.push({ role: 'assistant', content: msg.content });
    if (msg.stop_reason !== 'pause_turn')
      messages.push({ role: 'user', content: 'Now call submit_guide with the finished guide.' });
  }
  throw new Error('The AI did not finish the guide. Please try again.');
}

export async function POST(request: Request): Promise<Response> {
  const json = (status: number, message: string) => Response.json({ type: 'error', message }, { status });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, 'Repair guides are not set up yet: the Anthropic API key has not been added.');

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, 'Please sign in again.');
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return json(401, 'Please sign in again.');
  if (!isAllowed(data.user.email)) return json(403, 'This account is not allowed to create repair guides.');

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, 'Bad request');
  }
  const req = cleanRequest(body);
  if (typeof req === 'string') return json(400, req);

  const client = new Anthropic();
  const enc = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      const emit: Emit = (e) => controller.enqueue(enc.encode(JSON.stringify(e) + '\n'));
      try {
        const { guide, usage } = await writeGuide(client, req, emit);
        emit({ type: 'guide', guide, usage });
      } catch (e) {
        console.error('guide failed', e);
        const msg =
          e instanceof Anthropic.AuthenticationError
            ? 'The Anthropic API key was not accepted. Check it in Vercel.'
            : e instanceof Anthropic.RateLimitError
              ? 'Too many requests right now. Wait a minute and try again.'
              : e instanceof Anthropic.APIError && /credit|billing/i.test(e.message)
                ? 'The Anthropic account is out of credit. Add credit at console.anthropic.com.'
                : e instanceof Error
                  ? e.message
                  : 'Something went wrong writing the guide.';
        emit({ type: 'error', message: msg });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(out, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
