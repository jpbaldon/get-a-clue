import { describe, expect, it } from 'vitest';

import { completeSet } from '@/test/fixtures';

import {
  clueWasDisplayed,
  displayedKeysInPlay,
  editClue,
  editLastTrumpet,
  hasUnplayedClues,
  lastTrumpetWasDisplayed,
  newQuestionSetDraft,
  setComplete,
  setInPlay,
  withoutDisplayedClue,
  withoutDisplayedLastTrumpet,
} from './question-set';
import { SAMPLE_SET } from './sample-set';
import type { QuestionSet } from './types';

it('starts a draft that plays 5 categories, with room for 6 and separate clue objects', () => {
  const draft = newQuestionSetDraft('me');
  expect(draft.categoryCount).toBe(5);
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

describe('a set that plays 5 categories', () => {
  it('ignores an unfinished sixth category until it is played', () => {
    const set = completeSet(5);
    set.round1.categories[5] = '';
    set.round2.clues[5][0].text = '';
    expect(setComplete(set)).toBe(true);
    expect(setComplete({ ...set, categoryCount: 6 })).toBe(false);
    set.round1.clues[4][0].text = '';
    expect(setComplete(set)).toBe(false);
  });

  it('is trimmed for play without losing the saved category', () => {
    const set = completeSet(5);
    const played = setInPlay(set);
    expect([played.round1.categories.length, played.round2.clues.length]).toEqual([5, 5]);
    expect([set.round1.categories.length, set.round2.clues.length]).toEqual([6, 6]);
  });

  it('knows whether the sixth category has clues', () => {
    expect(hasUnplayedClues(completeSet(5))).toBe(true);
    expect(hasUnplayedClues(completeSet(6))).toBe(false);
    expect(hasUnplayedClues(newQuestionSetDraft('me'))).toBe(false);
  });

  it('leaves out displayed marks in the sixth category', () => {
    const displayedKeys = ['round1:4:0', 'round2:5:0', 'lastTrumpet'];
    expect(displayedKeysInPlay({ displayedKeys, categoryCount: 5 })).toEqual(['round1:4:0', 'lastTrumpet']);
    expect(displayedKeysInPlay({ displayedKeys, categoryCount: 6 })).toEqual(displayedKeys);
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

describe('shown marks while typing', () => {
  const shownSet = (): QuestionSet => ({ ...completeSet(), displayedKeys: ['round1:0:0', 'round1:1:2', 'lastTrumpet'] });

  it('clear when a clue is edited, and come back only when the clue and answer are both undone', () => {
    const typedOver = new Map<string, string>();
    const original = shownSet();
    const { text, answer } = original.round1.clues[1][2];
    const edit = (set: QuestionSet, changes: { text?: string; answer?: string }) => editClue(set, 'round1', 1, 2, changes, typedOver);

    let set = edit(original, { text: `${text}x` });
    expect(set.round1.clues[1][2].text).toBe(`${text}x`);
    expect(set.displayedKeys).toEqual(['round1:0:0', 'lastTrumpet']);
    set = edit(set, { answer: 'Changed' });
    set = edit(set, { text });
    expect(clueWasDisplayed(set, 'round1', 1, 2)).toBe(false);
    set = edit(set, { answer });
    expect(clueWasDisplayed(set, 'round1', 1, 2)).toBe(true);
    expect(set.round1).toEqual(original.round1);
  });

  it('stay cleared if the host cleared them on purpose, even after an undone edit', () => {
    const typedOver = new Map<string, string>();
    const original = shownSet();
    const { text } = original.round1.clues[1][2];
    const edit = (set: QuestionSet, next: string) => editClue(set, 'round1', 1, 2, { text: next }, typedOver);

    let set = edit(edit(original, 'x'), text);
    set = { ...set, displayedKeys: withoutDisplayedClue(set.displayedKeys, 'round1', 1, 2) };
    set = edit(edit(set, 'x'), text);
    expect(clueWasDisplayed(set, 'round1', 1, 2)).toBe(false);
  });

  it('work the same way for the Last Trumpet', () => {
    const typedOver = new Map<string, string>();
    const original = shownSet();
    const edited = editLastTrumpet(original, { category: 'x' }, typedOver);
    expect(lastTrumpetWasDisplayed(edited)).toBe(false);
    const undone = editLastTrumpet(edited, { category: original.lastTrumpet.category }, typedOver);
    expect(lastTrumpetWasDisplayed(undone)).toBe(true);
    expect(undone.lastTrumpet).toEqual(original.lastTrumpet);
  });
});
