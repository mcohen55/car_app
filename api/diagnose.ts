// Symptom checker: "I hear a rattle from the left A-pillar" -> a few follow-up questions -> likely causes for this exact car,
// ranked, each with a quick check, a DIY rating and the repair it points to.
// Runs on Vercel as a server function so the Anthropic API key never reaches the browser.
//
// Request (POST, JSON, with the signed-in person's Supabase access token as a Bearer token):
//   { step: 'questions', vehicle, symptom, context }            -> {"type":"questions","questions":{...},"usage":{...}}
//   { step: 'diagnose', vehicle, symptom, answers, context }    -> {"type":"status",...}* then {"type":"diagnosis","diagnosis":{...},"usage":{...}}
// Errors: {"type":"error","message":"..."}. Responses are newline-delimited JSON, like api/guide.ts.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';

export const MODEL = 'claude-opus-5-5';
// Published per-token prices for the model above (USD per million tokens) and per web search.
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2, search: 0.01 };

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://temgmbpeyhbsvysoncuk.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY ?? 'sb_publishable_DwH92ZWY_-NDYpf1DOEdEg_w5RZIp0l';

export interface DiagnoseRequest {
  step: 'questions' | 'diagnose';
  vehicle: { year: number; make: string; model: string; trim?: string; engine?: string; odometer?: number };
  symptom: string;
  answers: { question: string; answer: string }[];
  /** What the app already knows: trouble codes from the last scan, recent service. */
  context: { codes: string[]; recentService: string[] };
}

const LIMITS = { symptom: 600, answers: 8, text: 300, codes: 12, service: 8 };

/** Check and trim what the browser sent. Returns an error message for bad input. */
export function cleanRequest(body: unknown): DiagnoseRequest | string {
  const b = body as Partial<DiagnoseRequest> | null;
  const v = b?.vehicle;
  if (!v || typeof v.year !== 'number' || typeof v.make !== 'string' || typeof v.model !== 'string') return 'Missing vehicle';
  if (typeof b?.symptom !== 'string' || !b.symptom.trim()) return 'Describe what you are noticing';
  if (b.step !== 'questions' && b.step !== 'diagnose') return 'Bad request';
  const str = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : undefined);
  const strs = (a: unknown, n: number, len: number) =>
    (Array.isArray(a) ? a : []).filter((s): s is string => typeof s === 'string' && !!s.trim()).slice(0, n).map((s) => s.slice(0, len));
  return {
    step: b.step,
    vehicle: {
      year: v.year,
      make: v.make.slice(0, 40),
      model: v.model.slice(0, 40),
      trim: str(v.trim, 40),
      engine: str(v.engine, 60),
      odometer: typeof v.odometer === 'number' ? Math.round(v.odometer) : undefined,
    },
    symptom: b.symptom.trim().slice(0, LIMITS.symptom),
    answers: (Array.isArray(b.answers) ? b.answers : [])
      .filter((a) => a && typeof a.question === 'string' && typeof a.answer === 'string' && a.answer.trim())
      .slice(0, LIMITS.answers)
      .map((a) => ({ question: a.question.slice(0, LIMITS.text), answer: a.answer.slice(0, LIMITS.text) })),
    context: {
      codes: strs(b.context?.codes, LIMITS.codes, 10),
      recentService: strs(b.context?.recentService, LIMITS.service, 120),
    },
  };
}

// ---------- shapes (strict: every field required; "" or [] when there's nothing) ----------
const str = { type: 'string' } as const;
const strList = { type: 'array', items: str } as const;
const obj = (properties: Record<string, unknown>) => ({ type: 'object' as const, properties, required: Object.keys(properties), additionalProperties: false });

export const QUESTIONS_SCHEMA = obj({
  restated: { ...str, description: 'The symptom restated in one plain sentence, e.g. "A rattle from the front left roof pillar, by the windshield."' },
  questions: {
    type: 'array',
    description: '3 to 5 questions that best separate the likely causes. Easiest to answer first.',
    items: obj({
      question: { ...str, description: 'Short, plain question a non-mechanic can answer, e.g. "When does it happen?"' },
      why: { ...str, description: 'Under 12 words: what the answer tells us, e.g. "Bumps point to loose trim; speed points to wind."' },
      options: { ...strList, description: '2 to 6 short answer choices (under 6 words each). Do not include "Not sure"; the app adds it.' },
      multi: { type: 'boolean', description: 'true if more than one choice can be true at once' },
    }),
  },
});

export const DIAGNOSIS_SCHEMA = obj({
  title: { ...str, description: 'Short name for the symptom, e.g. "Rattle from the left A-pillar"' },
  summary: { ...str, description: 'Two plain sentences: what is most likely going on, and how sure you are.' },
  safe_to_drive: {
    type: 'string',
    enum: ['yes', 'caution', 'no'],
    description: 'yes = annoying but harmless; caution = drive gently and get it checked soon; no = stop driving (brakes, steering, overheating, fuel smell, wheel or suspension coming loose).',
  },
  safety_note: { ...str, description: 'One sentence explaining the safe_to_drive answer.' },
  causes: {
    type: 'array',
    description: '3 to 6 causes, most likely first.',
    items: obj({
      name: { ...str, description: 'The part and what is wrong with it, e.g. "Loose A-pillar trim clip"' },
      likelihood: { type: 'string', enum: ['high', 'medium', 'low'] },
      why_it_fits: { ...str, description: 'One or two sentences tying this cause to what the owner told you.' },
      known_issue: { ...str, description: 'If this is a documented problem on this model (TSB, recall, widely reported), say so in one sentence and cite it. "" otherwise.' },
      how_to_check: { ...strList, description: '1 to 3 simple checks the owner can do without tools or with basic tools, e.g. "Press on the pillar trim while a helper drives over a bump."' },
      fix: { ...str, description: 'One sentence: what fixing it involves.' },
      rating: {
        type: 'string',
        enum: ['easy', 'moderate', 'advanced', 'pro'],
        description: 'DIY difficulty of the fix. easy = a first-timer with basic hand tools; moderate = some experience; advanced = special tools or disassembly; pro = needs a shop (airbags, lifts, programming, safety-critical).',
      },
      diy_cost_low: { type: 'integer', description: 'Parts cost, US dollars. 0 if free (just tightening).' },
      diy_cost_high: { type: 'integer' },
      shop_cost_low: { type: 'integer', description: 'Typical independent-shop price, parts and labor, US dollars.' },
      shop_cost_high: { type: 'integer' },
      guide_topic: { ...str, description: 'A short repair task to write a step-by-step guide for, e.g. "Re-secure the A-pillar trim panel". Verb first.' },
      sources: { ...strList, description: 'ids of sources supporting this cause' },
    }),
  },
  tell_your_mechanic: { ...str, description: 'Two or three sentences the owner can read to a shop: the symptom, when it happens, and what to check first.' },
  sources: { type: 'array', items: obj({ id: { ...str, description: 'Short id like "w1"' }, title: str, url: str }) },
  caveats: { ...str, description: 'Anything uncertain. "" if none.' },
});

const QUESTIONS_SYSTEM = `You are a patient master technician helping a car owner who is not a mechanic figure out what is wrong.
They describe a noise, smell, vibration, leak, warning or feeling. Before guessing, a good technician asks a few quick questions that split the likely causes apart: when it happens (cold, warm, over bumps, turning, braking, speeding up, at a certain speed), where exactly it comes from, what it sounds or feels like, and whether anything changed recently.
Ask 3 to 5 questions with tap-to-answer choices, the easiest first. Use plain words. Call submit_questions once. Do not write anything else.`;

const DIAGNOSE_SYSTEM = `You are a master technician diagnosing a symptom on one specific car for an owner who is not a mechanic. Your answer replaces a call to a trusted mechanic friend, so be accurate, honest about uncertainty and clear about safety.

How to work:
1. Think through the mechanical causes that fit the symptom and the owner's answers, using general repair knowledge.
2. Use web search to check what is known for this exact year, make and model: technical service bulletins, recalls, and problems widely reported on owner forums. Prefer NHTSA, manufacturer, repair-information sites and large model-specific forums. Use at most 4 searches.
3. Rank 3 to 6 causes from most to least likely for this car and these answers. Common and cheap causes usually come before rare and expensive ones unless the answers say otherwise.
4. Call submit_diagnosis once with the result. Do not write the answer as plain text.

Rules:
- Plain words. Name each part and where it is ("the grab handle above the driver's door").
- Every check you suggest must be safe for a beginner. Never suggest working under a car held only by a jack, or touching hot or moving parts.
- If anything points to brakes, steering, suspension parts coming loose, a wheel, fuel smell, overheating or smoke, set safe_to_drive to "no" or "caution" and say why.
- Only call something a known issue if a source says so, and cite it.
- If the answers are "Not sure", widen the ranking rather than guessing.`;

const QUESTIONS_TOOL: Anthropic.Beta.BetaTool = {
  name: 'submit_questions',
  description: 'Submit the follow-up questions. Call exactly once.',
  strict: true,
  input_schema: QUESTIONS_SCHEMA,
};
const DIAGNOSIS_TOOL: Anthropic.Beta.BetaTool = {
  name: 'submit_diagnosis',
  description: 'Submit the ranked likely causes. Call exactly once, after any web searches.',
  strict: true,
  input_schema: DIAGNOSIS_SCHEMA,
};

export function buildPrompt(r: DiagnoseRequest): string {
  const v = r.vehicle;
  const car = [v.year, v.make, v.model, v.trim, v.engine && `(${v.engine})`].filter(Boolean).join(' ');
  const lines = [
    `Car: ${car}${v.odometer ? `, ${v.odometer.toLocaleString('en-US')} miles` : ''}`,
    `What the owner noticed: "${r.symptom}"`,
  ];
  if (r.context.codes.length) lines.push(`Trouble codes from the last scan: ${r.context.codes.join(', ')}`);
  if (r.context.recentService.length) lines.push(`Recent service:\n${r.context.recentService.map((s) => `- ${s}`).join('\n')}`);
  if (r.step === 'diagnose') {
    lines.push(r.answers.length ? `Their answers:\n${r.answers.map((a) => `- ${a.question} ${a.answer}`).join('\n')}` : 'They skipped the follow-up questions.');
    lines.push('Diagnose it now.');
  } else {
    lines.push('Ask your follow-up questions now.');
  }
  return lines.join('\n');
}

export interface DiagnoseUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  costUsd: number;
}

type RawUsage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null; server_tool_use?: { web_search_requests?: number } | null };

export function costOf(u: RawUsage): number {
  const m = 1_000_000;
  return (
    (u.input_tokens * PRICE.input) / m +
    (u.output_tokens * PRICE.output) / m +
    ((u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) / m +
    ((u.cache_read_input_tokens ?? 0) * PRICE.cacheRead) / m +
    (u.server_tool_use?.web_search_requests ?? 0) * PRICE.search
  );
}

/** Only these accounts may spend money on AI features. Comma-separated emails. */
export function isAllowed(email: string | undefined, list = process.env.AI_ALLOWED_EMAILS ?? process.env.GUIDE_ALLOWED_EMAILS ?? ''): boolean {
  const allowed = list.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !!email && allowed.includes(email.toLowerCase());
}

type Emit = (event: Record<string, unknown>) => void;

/** Asks Claude for either the questions or the diagnosis; lets it search the web for the diagnosis. */
export async function runStep(client: Anthropic, req: DiagnoseRequest, emit: Emit) {
  const diagnose = req.step === 'diagnose';
  const toolName = diagnose ? 'submit_diagnosis' : 'submit_questions';
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: buildPrompt(req) }];
  const total = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: 0 } };
  if (diagnose) emit({ type: 'status', text: 'Thinking through what fits your answers' });

  for (let turn = 0; turn < 5; turn++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: diagnose ? 32000 : 8000,
      system: diagnose ? DIAGNOSE_SYSTEM : QUESTIONS_SYSTEM,
      output_config: { effort: diagnose ? 'medium' : 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      tools: diagnose ? [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4 }, DIAGNOSIS_TOOL] : [QUESTIONS_TOOL],
      messages,
    });
    stream.on('contentBlock', (block) => {
      if (block.type === 'server_tool_use' && block.name === 'web_search') {
        const q = (block.input as { query?: string })?.query;
        if (q) emit({ type: 'status', text: `Looking up known issues: ${q}` });
      }
      if (diagnose && block.type === 'tool_use' && block.name === toolName) emit({ type: 'status', text: 'Ranking the likely causes' });
    });
    const msg = await stream.finalMessage();
    const u = msg.usage;
    total.input_tokens += u.input_tokens;
    total.output_tokens += u.output_tokens;
    total.cache_creation_input_tokens += u.cache_creation_input_tokens ?? 0;
    total.cache_read_input_tokens += u.cache_read_input_tokens ?? 0;
    total.server_tool_use.web_search_requests += u.server_tool_use?.web_search_requests ?? 0;

    if (msg.stop_reason === 'refusal') throw new Error('The AI could not help with this one. Try describing it differently.');
    const submit = msg.content.find((b) => b.type === 'tool_use' && b.name === toolName);
    if (submit && submit.type === 'tool_use') {
      const usage: DiagnoseUsage = {
        model: msg.model,
        inputTokens: total.input_tokens + total.cache_read_input_tokens + total.cache_creation_input_tokens,
        outputTokens: total.output_tokens,
        searches: total.server_tool_use.web_search_requests,
        costUsd: Math.round(costOf(total) * 1000) / 1000,
      };
      return { result: submit.input, usage };
    }
    if (msg.stop_reason === 'max_tokens') throw new Error('The answer came out too long. Try a shorter description.');
    messages.push({ role: 'assistant', content: msg.content });
    if (msg.stop_reason !== 'pause_turn') messages.push({ role: 'user', content: `Now call ${toolName}.` });
  }
  throw new Error('The AI did not finish. Please try again.');
}

export async function POST(request: Request): Promise<Response> {
  const json = (status: number, message: string) => Response.json({ type: 'error', message }, { status });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, 'The symptom checker is not set up yet: the Anthropic API key has not been added.');

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, 'Please sign in again.');
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return json(401, 'Please sign in again.');
  if (!isAllowed(data.user.email)) return json(403, 'This account is not allowed to use the symptom checker.');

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
        const { result, usage } = await runStep(client, req, emit);
        emit(req.step === 'diagnose' ? { type: 'diagnosis', diagnosis: result, usage } : { type: 'questions', questions: result, usage });
      } catch (e) {
        console.error('diagnose failed', e);
        const msg =
          e instanceof Anthropic.AuthenticationError
            ? 'The Anthropic API key was not accepted. Check it in Vercel.'
            : e instanceof Anthropic.RateLimitError
              ? 'Too many requests right now. Wait a minute and try again.'
              : e instanceof Anthropic.APIError && /credit|billing/i.test(e.message)
                ? 'The Anthropic account is out of credit. Add credit at console.anthropic.com.'
                : e instanceof Error
                  ? e.message
                  : 'Something went wrong.';
        emit({ type: 'error', message: msg });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(out, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
