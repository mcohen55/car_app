import { expect, it } from 'vitest';
import { fmtCost, splitCitations } from './ask';

it('splits inline citations out of answer text', () => {
  expect(splitCitations('Use 5W-30 [m412]. Owners agree [w1, w2].')).toEqual([
    { text: 'Use 5W-30 ' }, { cite: 'm412' }, { text: '. Owners agree ' }, { cite: 'w1' }, { cite: 'w2' }, { text: '.' },
  ]);
  expect(splitCitations('No citations [here]')).toEqual([{ text: 'No citations [here]' }]);
});

it('shows cost in cents under a dollar', () => {
  expect(fmtCost(0.234)).toBe('23¢');
  expect(fmtCost(0.001)).toBe('1¢');
  expect(fmtCost(1.5)).toBe('$1.50');
});
