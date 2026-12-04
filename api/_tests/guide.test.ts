import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { buildPrompt, cleanRequest, costOf, isAllowed, writeGuide, type GuideRequest } from '../guide';

const req: GuideRequest = {
  vehicle: { year: 2011, make: 'Honda', model: 'CR-V', odometer: 151234 },
  topic: { kind: 'code', code: 'P0420', text: 'Catalyst efficiency below threshold' },
  excerpts: [{ page: 812, label: '11-210', text: 'Catalytic converter removal…' }],
};

describe('cleanRequest', () => {
  it('rejects missing pieces', () => {
    expect(cleanRequest(null)).toBe('Missing vehicle');
    expect(cleanRequest({ vehicle: req.vehicle, topic: { kind: 'other', text: 'x' } })).toBe('Missing problem');
  });
  it('caps how much manual text is sent', () => {
    const big = { ...req, excerpts: Array.from({ length: 30 }, (_, i) => ({ page: i, text: 'x'.repeat(9000) })) };
    const out = cleanRequest(big) as GuideRequest;
    expect(out.excerpts).toHaveLength(14);
    expect(out.excerpts[0].text).toHaveLength(4000);
  });
});

it('only lets listed accounts spend money', () => {
  expect(isAllowed('Me@Example.com', 'me@example.com, wife@example.com')).toBe(true);
  expect(isAllowed('stranger@example.com', 'me@example.com')).toBe(false);
  expect(isAllowed('me@example.com', '')).toBe(false);
});

it('prices a typical guide at about 30 cents', () => {
  const c = costOf({ input_tokens: 40000, output_tokens: 5000, server_tool_use: { web_search_requests: 4 } });
  expect(c).toBeCloseTo(0.3, 2);
});

it('puts the car, code and manual pages in the prompt', () => {
  const p = buildPrompt(req);
  expect(p).toContain('2011 Honda CR-V');
  expect(p).toContain('P0420');
  expect(p).toContain('id="m812"');
  expect(p).toContain('printed="11-210"');
});

function fakeClient(turns: Partial<Anthropic.Beta.BetaMessage>[]) {
  const calls: unknown[] = [];
  const stream = vi.fn((params: unknown) => {
    calls.push(structuredClone(params));
    const msg = { model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 100, server_tool_use: { web_search_requests: 1 } }, ...turns.shift() };
    return {
      on: (_e: string, cb: (b: unknown) => void) => (msg.content ?? []).forEach(cb),
      finalMessage: async () => msg,
    };
  });
  return { client: { beta: { messages: { stream } } } as unknown as Anthropic, calls };
}

describe('writeGuide', () => {
  it('continues a paused turn, nudges when it answers in text, and returns the submitted guide', async () => {
    const { client, calls } = fakeClient([
      { stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'CR-V P0420' } }] as never },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Here is your guide…' }] as never },
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'submit_guide', input: { title: 'Replace the catalytic converter' } }] as never },
    ]);
    const events: Record<string, unknown>[] = [];
    const out = await writeGuide(client, req, (e) => events.push(e));
    expect(out.guide).toEqual({ title: 'Replace the catalytic converter' });
    expect(out.usage.searches).toBe(3);
    expect(out.usage.costUsd).toBeGreaterThan(0);
    expect(events.map((e) => e.text)).toContain('Searching the web: CR-V P0420');
    const last = calls[2] as { messages: { role: string; content: unknown }[] };
    expect(last.messages.at(-1)).toEqual({ role: 'user', content: 'Now call submit_guide with the finished guide.' });
    expect((calls[1] as { messages: unknown[] }).messages).toHaveLength(2); // paused turn resent without a nudge
  });
  it('explains a refusal in plain words', async () => {
    const { client } = fakeClient([{ stop_reason: 'refusal', content: [] }]);
    await expect(writeGuide(client, req, () => {})).rejects.toThrow(/declined/);
  });
});
