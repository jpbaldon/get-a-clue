// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buzz, type PlayerGameView } from '@/lib/game';
import { makeGame } from '@/test/fixtures';

import { PlayerPlay } from './PlayerPlay';

vi.mock('@/lib/game', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/game')>()),
  buzz: vi.fn(async () => undefined),
}));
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
  vi.clearAllMocks();
  localStorage.clear();
  // jsdom has no Web Animations API.
  Element.prototype.animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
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

describe('extra wait for top players', () => {
  const tap = () => fireEvent.click(screen.getByRole('button', { name: 'BUZZ' }));
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  /** Buzzing is open, and ann waits 0.4 seconds longer than her teammate abe. */
  function openClue(): PlayerGameView {
    const game = waitingClue(false, null);
    game.meta!.phase = 'buzzOpen';
    game.public!.buzzHandicaps = { ann: 400 };
    return game;
  }

  it('holds back only the top player, and says why', () => {
    render(<PlayerPlay code="ABC234" uid="ann" game={openClue()} />);
    expect(screen.queryByText(/turns gold 0\.4 s later/)).not.toBeNull();
    wait(400);
    tap();
    expect(buzz).toHaveBeenCalledExactlyOnceWith('ABC234', 'ann');
    cleanup();

    render(<PlayerPlay code="ABC234" uid="abe" game={openClue()} />);
    expect(screen.queryByText(/on a roll/)).toBeNull();
    tap();
    expect(buzz).toHaveBeenLastCalledWith('ABC234', 'abe');
  });

  it('says to wait for gold until their own button is live, when buzzing opens after a delay', () => {
    const game = openClue();
    game.meta!.buzzOnDelay = true;
    render(<PlayerPlay code="ABC234" uid="ann" game={game} />);
    wait(399);
    expect(screen.queryByText('Wait for gold...')).not.toBeNull();
    wait(1);
    expect(screen.queryByText('Wait for gold...')).toBeNull();
    cleanup();

    render(<PlayerPlay code="ABC234" uid="abe" game={game} />);
    expect(screen.queryByText('Wait for gold...')).toBeNull();
  });

  it('drops the note once the team is locked out', () => {
    const game = openClue();
    game.public!.lockouts = { team1: true };
    render(<PlayerPlay code="ABC234" uid="ann" game={game} />);
    expect(screen.queryByText(/on a roll/)).toBeNull();
  });

  it('still penalizes a tap before the button turns gold', () => {
    render(<PlayerPlay code="ABC234" uid="ann" game={openClue()} />);
    wait(300);
    tap();
    wait(500);
    tap();
    expect(buzz).not.toHaveBeenCalled();
  });
});
