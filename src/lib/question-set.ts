import {
  DEFAULT_CATEGORY_COUNT,
  LAST_TRUMPET_DISPLAYED_KEY,
  MAX_CATEGORY_COUNT,
  ROW_COUNT,
  ROUND1_VALUES,
  ROUND2_VALUES,
} from './constants';
import { cellKey, type Clue, type QuestionSet, type RoundData, type RoundId } from './types';

const emptyClue = (): Clue => ({
  text: '',
  answer: '',
  doublePortion: false,
});

export function emptyRound(round: RoundId): RoundData {
  const values = round === 'round1' ? [...ROUND1_VALUES] : [...ROUND2_VALUES];

  return {
    categories: Array.from({ length: MAX_CATEGORY_COUNT }, (_, index) => `Category ${index + 1}`),
    values,
    clues: Array.from({ length: MAX_CATEGORY_COUNT }, () =>
      Array.from({ length: ROW_COUNT }, emptyClue),
    ),
  };
}

export function newQuestionSetDraft(ownerId: string): QuestionSet {
  const now = Date.now();

  return {
    id: '',
    ownerId,
    title: 'Untitled Set',
    updatedAt: now,
    categoryCount: DEFAULT_CATEGORY_COUNT,
    round1: emptyRound('round1'),
    round2: emptyRound('round2'),
    lastTrumpet: {
      category: '',
      clue: '',
      answer: '',
    },
    displayedKeys: [],
  };
}

type SetRounds = Pick<QuestionSet, 'categoryCount' | 'round1' | 'round2'>;

/** The set without the categories that are saved but not played. */
export function setInPlay<T extends SetRounds>(set: T): T {
  const trim = (round: RoundData): RoundData => ({
    ...round,
    categories: round.categories.slice(0, set.categoryCount),
    clues: round.clues.slice(0, set.categoryCount),
  });
  return { ...set, round1: trim(set.round1), round2: trim(set.round2) };
}

/** True if the set has clues or answers in categories it does not play. */
export function hasUnplayedClues(set: SetRounds): boolean {
  return [set.round1, set.round2].some((round) =>
    round.clues.slice(set.categoryCount).flat().some((clue) => clue.text.trim() || clue.answer.trim()),
  );
}

/** Displayed marks, leaving out clues in categories the set does not play. */
export function displayedKeysInPlay(set: Pick<QuestionSet, 'categoryCount' | 'displayedKeys'>): string[] {
  return (set.displayedKeys ?? []).filter(
    (key) => key === LAST_TRUMPET_DISPLAYED_KEY || Number(key.split(':')[1]) < set.categoryCount,
  );
}

export function clueWasDisplayed(set: Pick<QuestionSet, 'displayedKeys'>, round: RoundId, cat: number, row: number): boolean {
  return (set.displayedKeys ?? []).includes(cellKey(round, cat, row));
}

export function lastTrumpetWasDisplayed(set: Pick<QuestionSet, 'displayedKeys'>): boolean {
  return (set.displayedKeys ?? []).includes(LAST_TRUMPET_DISPLAYED_KEY);
}

export function withoutDisplayedClue(
  displayedKeys: string[] | undefined,
  round: RoundId,
  cat: number,
  row: number,
): string[] {
  const key = cellKey(round, cat, row);
  return (displayedKeys ?? []).filter((item) => item !== key);
}

export function withoutDisplayedLastTrumpet(displayedKeys: string[] | undefined): string[] {
  return (displayedKeys ?? []).filter((item) => item !== LAST_TRUMPET_DISPLAYED_KEY);
}

export function roundComplete(round: RoundData): boolean {
  return (
    round.categories.every((category) => category.trim()) &&
    round.clues.every((category) =>
      category.every((clue) => clue.text.trim() && clue.answer.trim()),
    )
  );
}

export function lastTrumpetComplete(set: Pick<QuestionSet, 'lastTrumpet'>): boolean {
  return Boolean(
    set.lastTrumpet.category.trim() &&
      set.lastTrumpet.clue.trim() &&
      set.lastTrumpet.answer.trim(),
  );
}

/** Categories that are saved but not played may be left unfinished. */
export function setComplete(set: SetRounds & Pick<QuestionSet, 'lastTrumpet'>): boolean {
  const { round1, round2 } = setInPlay(set);
  return roundComplete(round1) && roundComplete(round2) && lastTrumpetComplete(set);
}
