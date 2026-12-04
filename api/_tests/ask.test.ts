import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { MAX_SEARCHES, buildAskPrompt, cleanAsk, searchTerms, writeAnswer, type AskRequest } from '../ask';

const req: AskRequest = {
  step: 'answer',
  vehicle: { year: 2017, make: 'Ford', model: 'Explorer', trim: 'Platinum', engine: '3.5L EcoBoost V6', odometer: 98000 },
  question: 'How much oil does it take?',
  excerpts: [{ page: 412, label: '', manual: 'Owner manual', text: 'Engine oil capacity 6.0 qt' }],
};

describe('cleanAsk', () => {
  it('rejects a missing question and trims long input', () => {
    expect(cleanAsk({ vehicle: req.vehicle, question: '  ' })).toBe('Missing question');
    const r = cleanAsk({ ...req, question: 'x'.repeat(900), excerpts: Array.from({ length: 30 }, (_, i) => ({ page: i, text: 'y'.repeat(9000) })) });
    if (typeof r === 'string') throw new Error(r);
    expect(r.question).toHaveLength(500);
    expect(r.excerpts).toHaveLength(10);
    expect(r.excerpts[0].text).toHaveLength(3500);
  });
  it('defaults to the answer step', () => {
    const r = cleanAsk({ vehicle: req.vehicle, question: 'hi' });
    expect(typeof r !== 'string' && r.step).toBe('answer');
  });
});

it('puts the car, question and manual pages in the prompt', () => {
  const p = buildAskPrompt(req);
  expect(p).toContain('2017 Ford Explorer Platinum');
  expect(p).toContain('How much oil does it take?');
  expect(p).toContain('id="m412"');
});

it('reads search words from the small model, and survives bad output', async () => {
  const create = vi.fn()
    .mockResolvedValueOnce({ content: [{ type: 'text', text: '{"terms":["engine oil capacity","oil specification"]}' }], usage: { input_tokens: 200, output_tokens: 30 } })
    .mockResolvedValueOnce({ content: [{ type: 'text', text: 'not json' }], usage: { input_tokens: 200, output_tokens: 30 } });
  const client = { messages: { create } } as unknown as Anthropic;
  const a = await searchTerms(client, req);
  expect(a.terms).toEqual(['engine oil capacity', 'oil specification']);
  expect(a.costUsd).toBeLessThan(0.001);
  expect((await searchTerms(client, req)).terms).toEqual([]);
});

describe('writeAnswer', () => {
  it('caps web searches and returns the submitted answer with its cost', async () => {
    const calls: { tools: { max_uses?: number }[] }[] = [];
    const stream = vi.fn((params: { tools: { max_uses?: number }[] }) => {
      calls.push(params);
      const msg = {
        model: 'claude-opus-5-5',
        stop_reason: 'tool_use',
        usage: { input_tokens: 30000, output_tokens: 1200, server_tool_use: { web_search_requests: 2 } },
        content: [{ type: 'tool_use', id: 't1', name: 'submit_answer', input: { headline: 'It takes 6 quarts of 5W-30.' } }],
      };
      return { on: (_e: string, cb: (b: unknown) => void) => msg.content.forEach(cb), finalMessage: async () => msg };
    });
    const client = { beta: { messages: { stream } } } as unknown as Anthropic;
    const out = await writeAnswer(client, req, () => {});
    expect(out.answer).toEqual({ headline: 'It takes 6 quarts of 5W-30.' });
    expect(calls[0].tools[0].max_uses).toBe(MAX_SEARCHES);
    expect(out.usage.costUsd).toBeGreaterThan(0.1);
    expect(out.usage.costUsd).toBeLessThan(0.2);
  });
});
