import { describe, expect, it } from 'vitest';
import { buildPrompt, cleanRequest, costOf, isAllowed, type DiagnoseRequest } from '../diagnose';

const base = {
  step: 'diagnose',
  vehicle: { year: 2017, make: 'Ford', model: 'Explorer', trim: 'Platinum', odometer: 98000 },
  symptom: 'Rattle from the left A-pillar over bumps',
  answers: [{ question: 'When does it happen?', answer: 'Over bumps' }],
  context: { codes: ['P0420'], recentService: ['2026-10-01: Windshield replaced'] },
};

describe('cleanRequest', () => {
  it('rejects missing pieces', () => {
    expect(cleanRequest(null)).toBe('Missing vehicle');
    expect(cleanRequest({ ...base, symptom: '  ' })).toBe('Describe what you are noticing');
    expect(cleanRequest({ ...base, step: 'other' })).toBe('Bad request');
  });
  it('caps answers and drops empty ones', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ question: `Q${i}`, answer: i === 0 ? '' : 'yes' }));
    const out = cleanRequest({ ...base, answers: many }) as DiagnoseRequest;
    expect(out.answers).toHaveLength(8);
    expect(out.answers[0].question).toBe('Q1');
  });
  it('tolerates missing context', () => {
    const out = cleanRequest({ ...base, context: undefined }) as DiagnoseRequest;
    expect(out.context).toEqual({ codes: [], recentService: [] });
  });
});

it('puts the car, symptom, answers and what the app knows in the prompt', () => {
  const p = buildPrompt(cleanRequest(base) as DiagnoseRequest);
  expect(p).toContain('2017 Ford Explorer Platinum');
  expect(p).toContain('98,000 miles');
  expect(p).toContain('left A-pillar');
  expect(p).toContain('When does it happen? Over bumps');
  expect(p).toContain('P0420');
  expect(p).toContain('Windshield replaced');
});

it('asks questions without answers on the first step', () => {
  const p = buildPrompt(cleanRequest({ ...base, step: 'questions', answers: [] }) as DiagnoseRequest);
  expect(p).toContain('Ask your follow-up questions now.');
  expect(p).not.toContain('Their answers');
});

it('only lets listed accounts spend money', () => {
  expect(isAllowed('Me@Example.com', 'me@example.com')).toBe(true);
  expect(isAllowed('stranger@example.com', 'me@example.com')).toBe(false);
});

it('prices a typical check at about 25 cents', () => {
  expect(costOf({ input_tokens: 30000, output_tokens: 4500, server_tool_use: { web_search_requests: 4 } })).toBeCloseTo(0.25, 2);
});
