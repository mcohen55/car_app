import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { fmtMinutes, topicFromParams, topicKey } from './guide';

it('names topics so the same problem reopens the saved guide', () => {
  expect(topicKey({ kind: 'code', code: 'p0420', text: 'x' })).toBe('code:P0420');
  expect(topicKey({ kind: 'problem', text: '  Squeaky   Brakes ' })).toBe('problem:squeaky brakes');
  expect(topicKey({ kind: 'maintenance', itemId: 'air', text: 'Engine air filter' })).toBe('item:air');
});

it('reads the topic from the address', () => {
  expect(topicFromParams(new URLSearchParams('code=p0420'))).toMatchObject({ kind: 'code', code: 'P0420' });
  expect(topicFromParams(new URLSearchParams('q=brakes squeak'))).toEqual({ kind: 'problem', text: 'brakes squeak' });
  expect(topicFromParams(new URLSearchParams(''))).toBeUndefined();
});

it('formats job time', () => {
  expect(fmtMinutes(20, 40)).toBe('20–40 min');
  expect(fmtMinutes(30, 30)).toBe('30 min');
  expect(fmtMinutes(60, 180)).toBe('1–3 hr');
  expect(fmtMinutes(120, 120)).toBe('2 hr');
});
