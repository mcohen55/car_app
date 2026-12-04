// Reads a photo or PDF of a mechanic's bill or estimate and returns its contents as structured data.
// Runs on Vercel as a server function, so the Anthropic API key never reaches the browser.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://temgmbpeyhbsvysoncuk.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? 'sb_publishable_DwH92ZWY_-NDYpf1DOEdEg_w5RZIp0l';
const MODEL = 'claude-opus-5-5';
// Opus 5.5 list prices, dollars per million tokens. Used only to show what each scan cost.
const PRICE_IN = 4;
const PRICE_OUT = 20;
const MAX_PAGES = 8;

type PageIn = { mediaType: string; data: string };
interface Body {
  pages?: PageIn[];
  vehicle?: { year?: number; make?: string; model?: string; trim?: string; engine?: string; odometer?: number; vin?: string };
  schedule?: { id: string; name: string }[];
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Signed-in, and on the spending allowlist when one is set. */
async function caller(request: Request): Promise<{ email?: string } | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await createClient(SUPABASE_URL, SUPABASE_KEY).auth.getUser(token);
  if (error || !data.user) return null;
  const list = (process.env.AI_ALLOWED_EMAILS ?? process.env.GUIDE_ALLOWED_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const email = data.user.email?.toLowerCase();
  if (list.length && (!email || !list.includes(email))) return null;
  return { email };
}

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] });

function outputSchema(scheduleIds: string[]) {
  return {
    type: 'object',
    additionalProperties: false,
    required: [
      'readable', 'problem', 'docType', 'shop', 'date', 'odometer', 'documentNumber', 'vehicleOnDocument',
      'summary', 'lineItems', 'partsTotal', 'laborTotal', 'taxTotal', 'total', 'scheduleItemIds', 'recommendations', 'notes',
    ],
    properties: {
      readable: { type: 'boolean', description: 'False if the pages are not a car repair bill or estimate, or are too blurry to read.' },
      problem: nullable({ type: 'string', description: 'If not readable or something important is missing, a short plain-English explanation for the car owner.' }),
      docType: { type: 'string', enum: ['bill', 'estimate', 'unclear'], description: 'bill = work already done and charged (invoice, repair order, receipt). estimate = quote for work not yet done.' },
      shop: nullable({ type: 'string', description: 'Business name of the shop or dealer.' }),
      date: nullable({ type: 'string', description: 'Service or estimate date as YYYY-MM-DD.' }),
      odometer: nullable({ type: 'integer', description: 'Mileage in / odometer reading on the document.' }),
      documentNumber: nullable({ type: 'string', description: 'Invoice, repair order or estimate number.' }),
      vehicleOnDocument: nullable({ type: 'string', description: 'Year, make, model and VIN as printed, if shown.' }),
      summary: { type: 'string', description: 'One short line in plain English, e.g. "Oil change, tire rotation and front brake pads".' },
      lineItems: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['description', 'category', 'partNumber', 'quantity', 'amount'],
          properties: {
            description: { type: 'string', description: 'Plain-English description; expand shop abbreviations (R&R = remove and replace).' },
            category: { type: 'string', enum: ['part', 'labor', 'fluid', 'fee', 'tax', 'discount', 'other'] },
            partNumber: nullable({ type: 'string' }),
            quantity: nullable({ type: 'number' }),
            amount: nullable({ type: 'number', description: 'Line total in dollars. Discounts are negative.' }),
          },
        },
      },
      partsTotal: nullable({ type: 'number' }),
      laborTotal: nullable({ type: 'number' }),
      taxTotal: nullable({ type: 'number' }),
      total: nullable({ type: 'number', description: 'Grand total the customer pays (or would pay, for an estimate).' }),
      scheduleItemIds: {
        type: 'array',
        items: scheduleIds.length ? { type: 'string', enum: scheduleIds } : { type: 'string' },
        description: 'Ids from the provided maintenance schedule whose work was actually performed (bill) or is quoted (estimate). Inspections only count if the inspection itself was done.',
      },
      recommendations: {
        type: 'array',
        description: 'Work the shop recommended but did NOT do on this visit (often listed as "recommended", "declined", "future service"). Empty for an estimate.',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['description', 'estimatedCost', 'urgency'],
          properties: {
            description: { type: 'string' },
            estimatedCost: nullable({ type: 'number' }),
            urgency: { type: 'string', enum: ['now', 'soon', 'later', 'unknown'] },
          },
        },
      },
      notes: nullable({ type: 'string', description: 'Warranty terms, technician comments or measurements worth keeping (e.g. brake pad 3 mm, tire tread 5/32).' }),
    },
  };
}

const SYSTEM = `You read photos and PDFs of car repair paperwork (shop invoices, dealer repair orders, receipts, and estimates/quotes) for a car owner who is not a mechanic, and return exactly what the document says.
Rules:
- Copy numbers exactly. Never guess a date, mileage, price or part number that you cannot read; use null instead.
- Dates come back as YYYY-MM-DD. US documents write dates month/day/year.
- If several pages are given, they are pages of the same document unless clearly not.
- Write line item descriptions in plain English, keeping part numbers in partNumber.
- Only map work to the owner's maintenance schedule ids when the document clearly shows that work.`;

export async function POST(request: Request): Promise<Response> {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'Bill scanning is not switched on yet (no AI key on the server).' });
  if (!(await caller(request))) return json(401, { error: 'Please sign in again to scan documents.' });

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return json(400, { error: 'The upload could not be read.' });
  }
  const pages = (body.pages ?? []).slice(0, MAX_PAGES);
  if (!pages.length) return json(400, { error: 'No pages were uploaded.' });

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const p of pages) {
    if (p.mediaType === 'application/pdf')
      content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data } });
    else if (p.mediaType === 'image/jpeg' || p.mediaType === 'image/png' || p.mediaType === 'image/webp')
      content.push({ type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } });
    else return json(400, { error: `Unsupported file type ${p.mediaType}. Use a photo (JPG/PNG) or a PDF.` });
  }
  const v = body.vehicle ?? {};
  const schedule = (body.schedule ?? []).filter((i) => i && typeof i.id === 'string').slice(0, 80);
  content.push({
    type: 'text',
    text: [
      `Owner's car: ${[v.year, v.make, v.model, v.trim, v.engine].filter(Boolean).join(' ')}${v.vin ? `, VIN ${v.vin}` : ''}${v.odometer ? `, about ${v.odometer} miles now` : ''}.`,
      `Owner's maintenance schedule (id: name):\n${schedule.map((i) => `${i.id}: ${i.name}`).join('\n') || '(none)'}`,
      'Read the attached document and fill in the fields.',
    ].join('\n\n'),
  });

  const client = new Anthropic();
  try {
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: outputSchema(schedule.map((i) => i.id)) } },
      messages: [{ role: 'user', content }],
    });
    if (msg.stop_reason === 'refusal') return json(422, { error: 'The AI declined to read this document. Try a clearer photo.' });
    if (msg.stop_reason === 'max_tokens') return json(422, { error: 'This document is too long to read in one go. Try fewer pages.' });
    const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    const result = JSON.parse(text);
    const u = msg.usage;
    const inputTokens = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    const cost = (inputTokens * PRICE_IN + u.output_tokens * PRICE_OUT) / 1e6;
    return json(200, { result, cost: Math.round(cost * 1000) / 1000 });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'The AI is busy. Try again in a minute.' });
    if (e instanceof Anthropic.AuthenticationError) return json(503, { error: 'The AI key on the server is not valid.' });
    if (e instanceof Anthropic.BadRequestError) return json(400, { error: `The AI could not read this upload: ${e.message}` });
    if (e instanceof Anthropic.APIError) return json(502, { error: `The AI service had a problem (${e.status}). Try again.` });
    if (e instanceof SyntaxError) return json(502, { error: 'The AI answer was incomplete. Try again.' });
    throw e;
  }
}
