import { describe, expect, it } from 'vitest';

import { completeSet } from '@/test/fixtures';

import {
  clueWasDisplayed,
  lastTrumpetWasDisplayed,
  newQuestionSetDraft,
  setComplete,
  withoutDisplayedClue,
  withoutDisplayedLastTrumpet,
} from './question-set';
import { SAMPLE_SET } from './sample-set';
import type { QuestionSet } from './types';

it('starts a draft with a 6 by 5 board per round and separate clue objects', () => {
  const draft = newQuestionSetDraft('me');
  expect(draft.round1.clues.map((category) => category.length)).toEqual([5, 5, 5, 5, 5, 5]);
  expect(draft.round2.values).toEqual([400, 800, 1200, 1600, 2000]);
  draft.round1.clues[0][0].text = 'changed';
  expect(draft.round1.clues[0][1].text).toBe('');
  expect(draft.round1.clues[1][0].text).toBe('');
});

describe('setComplete', () => {
  it('accepts a full set and the built-in sample set', () => {
    expect(setComplete(completeSet())).toBe(true);
    expect(setComplete(SAMPLE_SET)).toBe(true);
  });

  it.each<[string, (set: QuestionSet) => void]>([
    ['clue text', (set) => { set.round1.clues[0][0].text = ' '; }],
    ['an answer', (set) => { set.round2.clues[5][4].answer = ''; }],
    ['a category', (set) => { set.round1.categories[2] = ''; }],
    ['the Last Trumpet answer', (set) => { set.lastTrumpet.answer = ''; }],
  ])('rejects a set missing %s', (_, blank) => {
    const set = completeSet();
    blank(set);
    expect(setComplete(set)).toBe(false);
  });
});

it('tracks and forgets displayed clues', () => {
  const displayedKeys = ['round1:0:1', 'round2:0:1', 'lastTrumpet'];
  expect(clueWasDisplayed({ displayedKeys }, 'round1', 0, 1)).toBe(true);
  expect(clueWasDisplayed({ displayedKeys }, 'round1', 1, 0)).toBe(false);
  expect(lastTrumpetWasDisplayed({ displayedKeys })).toBe(true);
  expect(withoutDisplayedClue(displayedKeys, 'round1', 0, 1)).toEqual(['round2:0:1', 'lastTrumpet']);
  expect(withoutDisplayedLastTrumpet(displayedKeys)).toEqual(['round1:0:1', 'round2:0:1']);
  expect(withoutDisplayedClue(undefined, 'round1', 0, 1)).toEqual([]);
});
