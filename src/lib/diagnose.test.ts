import { expect, it } from 'vitest';
import { NOT_SURE, answerLines, type FollowUp } from './diagnose';

const qs: FollowUp[] = [
  { question: 'When?', why: '', options: ['Bumps', 'Turning'], multi: true },
  { question: 'Cold or warm?', why: '', options: ['Cold', 'Warm'], multi: false },
  { question: 'Since when?', why: '', options: ['Weeks', 'Months'], multi: false },
];

it('turns taps into answers, leaving out "Not sure" and skipped questions', () => {
  expect(answerLines(qs, { 0: ['Bumps', 'Turning'], 1: [NOT_SURE] }, ' after new tires ')).toEqual([
    { question: 'When?', answer: 'Bumps, Turning' },
    { question: 'Anything else?', answer: 'after new tires' },
  ]);
});
