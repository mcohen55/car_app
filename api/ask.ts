// Answers a plain question about one car, from that car's own manual pages plus a few web searches.
// Runs on Vercel as a server function so the Anthropic API key never reaches the browser.
//
// Two steps, both POST with the signed-in person's Supabase access token as a Bearer token:
//   { step: "terms", vehicle, question }            -> { terms: string[] }  words to look up in the manual (fast, <1¢)
//   { step: "answer", vehicle, question, excerpts } -> newline-delimited JSON events, like api/guide.ts:
//        {"type":"status","text":"Searching the web: ..."}
//        {"type":"answer","answer":{...},"usage":{...}}
//        {"type":"error","message":"..."}
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { costOf, isAllowed, type GuideRequest } from './guide';

export const MODEL = 'claude-opus-5-5';
/** Small, fast model that turns a question into service-manual search words. */
export const TERMS_MODEL = 'claude-haiku-5-5';
const TERMS_PRICE = { input: 0.1, output: 0.5 };
/** Each search pulls in pages of results, which is most of the cost. Three keeps answers around 10–40¢. */
export const MAX_SEARCHES = 3;

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://temgmbpeyhbsvysoncuk.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY ?? 'sb_publishable_DwH92ZWY_-NDYpf1DOEdEg_w5RZIp0l';

export interface AskRequest {
  step: 'terms' | 'answer';
  vehicle: GuideRequest['vehicle'];
  question: string;
  excerpts: GuideRequest['excerpts'];
}

const LIMITS = { question: 500, excerpts: 10, excerptChars: 3500 };

export function cleanAsk(body: unknown): AskRequest | string {
  const b = body as Partial<AskRequest> | null;
  const v = b?.vehicle;
  if (!v || typeof v.year !== 'number' || typeof v.make !== 'string' || typeof v.model !== 'string') return 'Missing vehicle';
  if (typeof b?.question !== 'string' || !b.question.trim()) return 'Missing question';
  const str = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : undefined);
  return {
    step: b.step === 'terms' ? 'terms' : 'answer',
    vehicle: {
      year: v.year,
      make: v.make.slice(0, 40),
      model: v.model.slice(0, 40),
      trim: str(v.trim, 40),
      engine: str(v.engine, 60),
      odometer: typeof v.odometer === 'number' ? Math.round(v.odometer) : undefined,
    },
    question: b.question.trim().slice(0, LIMITS.question),
    excerpts: (Array.isArray(b.excerpts) ? b.excerpts : [])
      .filter((e) => e && typeof e.page === 'number' && typeof e.text === 'string')
      .slice(0, LIMITS.excerpts)
      .map((e) => ({ page: e.page, label: str(e.label, 12), manual: str(e.manual, 120), text: e.text.slice(0, LIMITS.excerptChars) })),
  };
}

export const carName = (v: AskRequest['vehicle']) => [v.year, v.make, v.model, v.trim, v.engine && `(${v.engine})`].filter(Boolean).join(' ');

// ---------- step 1: search words ----------

const TERMS_SCHEMA = {
  type: 'object' as const,
  properties: { terms: { type: 'array', items: { type: 'string' }, description: '3 to 6 short manual search phrases, best first' } },
  required: ['terms'],
  additionalProperties: false,
};

/** Owners ask "what oil does it take"; manuals say "engine oil capacity" and "SAE 5W-20". Bridge the two. */
export async function searchTerms(client: Anthropic, r: AskRequest): Promise<{ terms: string[]; costUsd: number }> {
  const msg = await client.messages.create({
    model: TERMS_MODEL,
    max_tokens: 1000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: TERMS_SCHEMA } },
    system:
      'You turn a car owner\'s question into words to search their owner\'s manual and factory service manual. Use the vocabulary those manuals use (section names, part names, spec words like "capacity", "torque", "specification", "replacement", "indicator", "warning light"). Each phrase 1 to 4 words. No car name, no question words.',
    messages: [{ role: 'user', content: `Car: ${carName(r.vehicle)}\nQuestion: ${r.question}` }],
  });
  const text = msg.content.find((b) => b.type === 'text');
  let terms: string[] = [];
  try {
    terms = (JSON.parse(text?.type === 'text' ? text.text : '{}') as { terms?: string[] }).terms ?? [];
  } catch {
    terms = [];
  }
  const u = msg.usage;
  const costUsd = (u.input_tokens * TERMS_PRICE.input + u.output_tokens * TERMS_PRICE.output) / 1_000_000;
  return { terms: terms.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 60)).slice(0, 6), costUsd };
}

// ---------- step 2: the answer ----------

const str = { type: 'string' } as const;
const strList = { type: 'array', items: str } as const;
const obj = (properties: Record<string, unknown>) => ({ type: 'object' as const, properties, required: Object.keys(properties), additionalProperties: false });

export const ANSWER_SCHEMA = obj({
  headline: { ...str, description: 'The direct answer in one short sentence, e.g. "It takes 6 quarts of 5W-30 synthetic." No hedging preamble.' },
  details: { ...strList, description: '1 to 4 short plain-language paragraphs that explain the answer. Cite source ids inline like [m212] or [w1].' },
  facts: {
    type: 'array',
    description: 'Key numbers or specs a person would want to copy down (capacities, part numbers, torque, intervals, fuse numbers). Empty if none.',
    items: obj({ label: str, value: { ...str, description: 'Short: the number and unit or the part number' }, source: { ...str, description: 'id of the source it came from' } }),
  },
  steps: { ...strList, description: 'If the question is "how do I", short numbered steps. Otherwise empty.' },
  caution: { ...str, description: 'A safety warning or "this needs a shop" note, only if it matters. "" if none.' },
  confidence: { type: 'string', enum: ['high', 'medium', 'low'], description: 'high = the manual states it for this car; medium = trusted web sources agree; low = sources disagree or are for a different year or engine.' },
  confidence_note: { ...str, description: 'One sentence on why, e.g. "Your manual lists this on page 19-4." or "Owners report different numbers; check the dipstick."' },
  guide_topic: { ...str, description: 'If this is really a repair or maintenance job the owner may want to do, a short task name for a step-by-step guide (e.g. "Replace the cabin air filter"). Otherwise "".' },
  follow_ups: { ...strList, description: '2 or 3 short follow-up questions this owner is likely to ask next.' },
  sources: {
    type: 'array',
    items: obj({
      id: { ...str, description: 'm + page number for manual pages (e.g. "m212"), w1, w2... for web pages' },
      kind: { type: 'string', enum: ['manual', 'web', 'video'] },
      title: str,
      url: { ...str, description: 'Web address, or "" for manual pages' },
      page: { type: 'integer', description: 'PDF page number for manual sources, 0 for web' },
    }),
  },
});

const SYSTEM = `You answer questions from a car owner about their own car. They are not a mechanic. Give them the answer first, in plain words, and show where it came from.

How to work:
1. Read the pages from this owner's manuals that you are given. They are for this exact car and are the most trusted source. Cite them as [m<page>].
2. If the manual pages fully answer the question, do not search. Otherwise use web search to fill gaps (at most ${MAX_SEARCHES} searches), aiming at this exact year, model and engine. Prefer the manufacturer, parts retailers, repair-information sites and well-known owner forums. Cite web pages as [w1], [w2]...
3. Call submit_answer once with the finished answer. Do not write the answer as plain text.

Rules:
- Lead with the answer. Short sentences. Name parts plainly and say where they are.
- Only give numbers (capacities, torque, part numbers, fuse numbers, pressures) that a source states, and cite it. If sources disagree or are for a different year or engine, say so and set confidence to low.
- List in sources only the manual pages and web pages you actually used.
- If the question is unsafe to do yourself (airbags, high-pressure fuel, refrigerant, lifting without stands), say so in caution.
- If the question is not about this car or cars at all, answer briefly and kindly that you only help with this car.`;

const SUBMIT_TOOL: Anthropic.Beta.BetaTool = {
  name: 'submit_answer',
  description: 'Submit the finished answer. Call exactly once, after any web searches.',
  strict: true,
  input_schema: ANSWER_SCHEMA,
};

export function buildAskPrompt(r: AskRequest): string {
  const v = r.vehicle;
  const pages = r.excerpts.length
    ? r.excerpts
        .map((e) => `<manual_page id="m${e.page}" page="${e.page}"${e.label ? ` printed="${e.label}"` : ''}${e.manual ? ` manual="${e.manual}"` : ''}>\n${e.text}\n</manual_page>`)
        .join('\n\n')
    : '(No manual pages matched this question.)';
  return `Car: ${carName(v)}${v.odometer ? `, ${v.odometer.toLocaleString('en-US')} miles` : ''}
Question: "${r.question}"

Pages from this owner's manuals that matched (manual sources use id "m" + page number, and page = that number):
${pages}`;
}

export interface AskUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  costUsd: number;
}

type Emit = (event: Record<string, unknown>) => void;

export async function writeAnswer(client: Anthropic, req: AskRequest, emit: Emit) {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: buildAskPrompt(req) }];
  const total = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: 0 } };
  emit({ type: 'status', text: req.excerpts.length ? `Reading ${req.excerpts.length} pages from your manual` : 'Nothing in your manual matched; checking online' });

  for (let turn = 0; turn < 5; turn++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: MAX_SEARCHES, user_location: { type: 'approximate', country: 'US' } }, SUBMIT_TOOL],
      messages,
    });
    stream.on('contentBlock', (block) => {
      if (block.type === 'server_tool_use' && block.name === 'web_search') {
        const q = (block.input as { query?: string })?.query;
        if (q) emit({ type: 'status', text: `Searching the web: ${q}` });
      }
      if (block.type === 'tool_use' && block.name === 'submit_answer') emit({ type: 'status', text: 'Writing the answer' });
    });
    const msg = await stream.finalMessage();
    const u = msg.usage;
    total.input_tokens += u.input_tokens;
    total.output_tokens += u.output_tokens;
    total.cache_creation_input_tokens += u.cache_creation_input_tokens ?? 0;
    total.cache_read_input_tokens += u.cache_read_input_tokens ?? 0;
    total.server_tool_use.web_search_requests += u.server_tool_use?.web_search_requests ?? 0;

    if (msg.stop_reason === 'refusal') throw new Error('The AI declined to answer this. Try asking it a different way.');
    const submit = msg.content.find((b) => b.type === 'tool_use' && b.name === 'submit_answer');
    if (submit && submit.type === 'tool_use') {
      const usage: AskUsage = {
        model: msg.model,
        inputTokens: total.input_tokens + total.cache_read_input_tokens + total.cache_creation_input_tokens,
        outputTokens: total.output_tokens,
        searches: total.server_tool_use.web_search_requests,
        costUsd: costOf(total),
      };
      return { answer: submit.input, usage };
    }
    if (msg.stop_reason === 'max_tokens') throw new Error('The answer came out too long. Try a narrower question.');
    messages.push({ role: 'assistant', content: msg.content });
    if (msg.stop_reason !== 'pause_turn') messages.push({ role: 'user', content: 'Now call submit_answer with the finished answer.' });
  }
  throw new Error('The AI did not finish the answer. Please try again.');
}

export async function POST(request: Request): Promise<Response> {
  const json = (status: number, message: string) => Response.json({ type: 'error', message }, { status });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, 'Questions are not set up yet: the Anthropic API key has not been added.');

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, 'Please sign in again.');
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return json(401, 'Please sign in again.');
  if (!isAllowed(data.user.email)) return json(403, 'This account is not allowed to ask questions.');

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, 'Bad request');
  }
  const req = cleanAsk(body);
  if (typeof req === 'string') return json(400, req);
  const client = new Anthropic();

  if (req.step === 'terms') {
    try {
      return Response.json(await searchTerms(client, req));
    } catch (e) {
      console.error('ask terms failed', e);
      // Not fatal: the app falls back to searching the question's own words.
      return Response.json({ terms: [], costUsd: 0 });
    }
  }

  const enc = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      const emit: Emit = (e) => controller.enqueue(enc.encode(JSON.stringify(e) + '\n'));
      try {
        const { answer, usage } = await writeAnswer(client, req, emit);
        emit({ type: 'answer', answer, usage });
      } catch (e) {
        console.error('ask failed', e);
        const msg =
          e instanceof Anthropic.AuthenticationError
            ? 'The Anthropic API key was not accepted. Check it in Vercel.'
            : e instanceof Anthropic.RateLimitError
              ? 'Too many requests right now. Wait a minute and try again.'
              : e instanceof Anthropic.APIError && /credit|billing/i.test(e.message)
                ? 'The Anthropic account is out of credit. Add credit at console.anthropic.com.'
                : e instanceof Error
                  ? e.message
                  : 'Something went wrong answering the question.';
        emit({ type: 'error', message: msg });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(out, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
