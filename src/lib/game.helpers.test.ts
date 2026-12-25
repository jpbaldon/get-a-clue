import { describe, expect, it } from 'vitest';

import {
  canStartLastTrumpet,
  clampBuzzCooldownSeconds,
  clampBuzzDelaySeconds,
  clueCategory,
  doublePortionClueHidden,
  formatMoney,
  generateRoomCode,
  isLastTrumpetPhase,
  isPlacedWager,
} from './game';

describe('buzz timing limits', () => {
  it.each([[0, 1], [7.9, 7], ['12', 12], [99, 30], [undefined, 5], ['abc', 5]])(
    'a delay of %s becomes %s',
    (input, expected) => {
      expect(clampBuzzDelaySeconds(input)).toBe(expected);
    },
  );

  it.each([[-1, 0], [0, 0], [3, 3], [99, 5], [undefined, 1]])('a cooldown of %s becomes %s', (input, expected) => {
    expect(clampBuzzCooldownSeconds(input)).toBe(expected);
  });
});

describe('wagers', () => {
  it('count as placed at 0, but not when missing', () => {
    expect([0, 5, null, undefined, NaN].map(isPlacedWager)).toEqual([true, true, false, false, false]);
  });

  it('are shown as money, or as a placeholder', () => {
    expect(formatMoney(0)).toBe('$0');
    expect(formatMoney(undefined)).toBe('not set');
    expect(formatMoney(null, '$0')).toBe('$0');
  });
});

describe('clues', () => {
  it('find their category in the right round', () => {
    const categories = { round1Categories: ['A', 'B'], round2Categories: ['C', 'D'] };
    expect(clueCategory(categories, { round: 'round2', cat: 1 })).toBe('D');
    expect(clueCategory(categories, { round: 'round1', cat: 9 })).toBe('');
    expect(clueCategory(null, null)).toBe('');
  });

  it('are hidden only for a Double Portion without text', () => {
    expect(doublePortionClueHidden({ doublePortion: true, text: '' })).toBe(true);
    expect(doublePortionClueHidden({ doublePortion: true, text: 'x' })).toBe(false);
    expect(doublePortionClueHidden({ doublePortion: false, text: '' })).toBe(false);
  });
});

it('knows which phases belong to The Last Trumpet', () => {
  expect(canStartLastTrumpet('board')).toBe(true);
  expect(canStartLastTrumpet('lobby')).toBe(false);
  expect(canStartLastTrumpet('lastTrumpetWager')).toBe(false);
  expect(isLastTrumpetPhase('lastTrumpetReveal')).toBe(true);
  expect(isLastTrumpetPhase('ended')).toBe(false);
});

it('makes room codes without easily confused characters', () => {
  for (let i = 0; i < 200; i += 1) expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
});
