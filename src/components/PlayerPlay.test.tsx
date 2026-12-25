// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { PlayerGameView } from '@/lib/game';
import { makeGame } from '@/test/fixtures';

import { PlayerPlay } from './PlayerPlay';

vi.mock('./Conferral', () => ({ Conferral: () => null }));

/** A regular clue that is waiting for buzzing to open. */
function waitingClue(buzzOnDelay: boolean, buzzOpensAt: number | null): PlayerGameView {
  const { meta, public: gamePublic, players, teams } = makeGame();
  return {
    meta: { ...meta, phase: 'clue', buzzOnReveal: false, buzzOnDelay },
    public: {
      ...gamePublic,
      buzzOpensAt,
      currentClue: { round: 'round1', cat: 0, row: 0, text: 'clue', value: 200, doublePortion: false },
    },
    players,
    teams,
    myConfer: {},
    myLastTrumpet: null,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('keeps showing a running countdown after the host turns the delay off', () => {
  const opensAt = Date.now() + 3000;
  const { rerender } = render(<PlayerPlay code="ABC234" uid="ann" game={waitingClue(true, opensAt)} />);
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.queryByText('Buzzing in 2')).not.toBeNull();

  rerender(<PlayerPlay code="ABC234" uid="ann" game={waitingClue(false, opensAt)} />);
  expect(screen.queryByText('Buzzing in 2')).not.toBeNull();
});

it('shows no countdown when the host opens buzzing by hand', () => {
  render(<PlayerPlay code="ABC234" uid="ann" game={waitingClue(false, null)} />);
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.queryByText(/Buzzing in|Wait for gold/)).toBeNull();
});
