// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buzz,
  setDoublePortionWager,
  submitLastTrumpetAnswer,
  submitLastTrumpetWager,
  type PlayerGameView,
} from '@/lib/game';
import { makeGame } from '@/test/fixtures';

import { PlayerPlay } from './PlayerPlay';

vi.mock('@/lib/game', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/game')>()),
  buzz: vi.fn(async () => undefined),
  setDoublePortionWager: vi.fn(async () => undefined),
  submitLastTrumpetAnswer: vi.fn(async () => undefined),
  submitLastTrumpetWager: vi.fn(async () => undefined),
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

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const show = (game: PlayerGameView, uid = 'ann') => <PlayerPlay code="ABC234" uid={uid} game={game} />;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function openClue(): PlayerGameView {
  const game = waitingClue(false, null);
  game.meta!.phase = 'buzzOpen';
  return game;
}

/** Ann has to wager. Her team has $400, so the round 1 limit of $1000 applies. */
function doublePortion(): PlayerGameView {
  const game = waitingClue(false, null);
  game.meta!.phase = 'doublePortion';
  game.teams.team1.score = 400;
  game.public!.currentClue = { round: 'round1', cat: 5, row: 1, text: '', value: 400, doublePortion: true };
  return game;
}

function lastTrumpet(phase: 'lastTrumpetWager' | 'lastTrumpetAnswer'): PlayerGameView {
  const game = waitingClue(false, null);
  game.meta!.phase = phase;
  game.teams.team1.score = 800;
  game.public!.currentClue = null;
  game.public!.lastTrumpetCategory = 'Finale';
  return game;
}

it('tells a locked-out team why it cannot buzz, without penalizing taps', () => {
  const game = openClue();
  game.public!.lockouts = { team1: true };
  const { rerender } = render(show(game));
  expect(screen.queryByText('Your team already guessed on this clue.')).not.toBeNull();
  fireEvent.click(button('BUZZ'));

  // Another round opens straight away, so a cooldown from that tap would block this one.
  rerender(show(openClue()));
  fireEvent.click(button('BUZZ'));
  expect(buzz).toHaveBeenCalledTimes(1);
});

it('never drops a buzz because another action is still running', () => {
  vi.mocked(setDoublePortionWager).mockImplementationOnce(() => new Promise<void>(() => {}));
  const { rerender } = render(show(doublePortion()));
  type('Wager', '100');
  fireEvent.click(button('Lock wager'));
  expect(button('Lock wager').disabled).toBe(true);

  rerender(show(openClue()));
  fireEvent.click(button('BUZZ'));
  expect(buzz).toHaveBeenCalledTimes(1);
});

it('shows why a buzz failed', async () => {
  vi.mocked(buzz).mockRejectedValueOnce(new Error('Buzzing is not open.'));
  render(show(openClue()));
  fireEvent.click(button('BUZZ'));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByRole('alert').textContent).toContain('Buzzing is not open.');
});

describe('an old buzz error', () => {
  async function failedBuzz() {
    vi.mocked(buzz).mockRejectedValueOnce(new Error('Buzzing is not open.'));
    const view = render(show(openClue()));
    fireEvent.click(button('BUZZ'));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.queryByRole('alert')).not.toBeNull();
    return view;
  }

  it('is gone on the next clue, even in the same phase', async () => {
    const { rerender } = await failedBuzz();
    const next = openClue();
    next.public!.currentClue!.row = 1;
    rerender(show(next));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is gone when the phase changes', async () => {
    const { rerender } = await failedBuzz();
    rerender(show(waitingClue(false, null)));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is gone as soon as the player buzzes again', async () => {
    await failedBuzz();
    vi.mocked(buzz).mockImplementationOnce(() => new Promise<void>(() => {}));
    fireEvent.click(button('BUZZ'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Double Portion', () => {
  it('only accepts a wager in range, up to the highest value of the round', () => {
    render(show(doublePortion()));
    for (const bad of ['', '4', '1001', '10.5', '-5']) {
      type('Wager', bad);
      expect(button('Lock wager').disabled).toBe(true);
    }
    type('Wager', '1000');
    fireEvent.click(button('Lock wager'));
    expect(setDoublePortionWager).toHaveBeenCalledExactlyOnceWith('ABC234', 'ann', 1000);
  });

  it('keeps the clue hidden until it is public, and lets only the controller wager', () => {
    const game = doublePortion();
    const { rerender } = render(show(game, 'abe'));
    expect(screen.queryByText(/Waiting for Ann to wager/)).not.toBeNull();
    expect(screen.queryByLabelText('Wager')).toBeNull();

    game.public!.doublePortionWager = 500;
    rerender(show(structuredClone(game), 'abe'));
    expect(screen.queryByText('Wager locked. The clue is coming up.')).not.toBeNull();

    game.public!.currentClue!.text = 'the clue';
    rerender(show(structuredClone(game), 'abe'));
    expect(screen.queryByText('the clue')).not.toBeNull();
    expect(screen.queryByText(/coming up/)).toBeNull();
  });
});

describe('scores, while Ann of team 1 has control', () => {
  const card = (team: string) => screen.getByRole('heading', { name: team, level: 3 }).closest('article')!;
  const highlighted = (team: string) => card(team).className.includes('border-gold');

  it("highlights the player's own team, not the team in control", () => {
    render(show(waitingClue(false, null), 'bob'));
    expect(card('Team 2').textContent).toContain('Your team');
    expect(card('Team 2').textContent).not.toContain('In control');
    expect(card('Team 1').textContent).toContain('In control');
    expect(card('Team 1').textContent).not.toContain('Your team');
    expect([highlighted('Team 1'), highlighted('Team 2')]).toEqual([false, true]);
  });

  it('shows both labels when the player is on the team in control', () => {
    render(show(waitingClue(false, null)));
    expect(card('Team 1').textContent).toContain('Your team · In control');
    expect(card('Team 2').textContent).not.toMatch(/Your team|In control/);
    expect([highlighted('Team 1'), highlighted('Team 2')]).toEqual([true, false]);
  });

  it('says "You" in free-for-all', () => {
    const game = waitingClue(false, null);
    game.meta!.mode = 'ffa';
    render(show(game, 'bob'));
    expect(card('Team 2').textContent).toContain('You');
    expect(card('Team 2').textContent).not.toContain('Your team');
  });
});

describe('The Last Trumpet', () => {
  it('does not carry over a Double Portion wager', () => {
    const { rerender } = render(show(doublePortion()));
    type('Wager', '500');
    rerender(show(lastTrumpet('lastTrumpetWager')));
    expect(screen.getByLabelText<HTMLInputElement>('Wager').value).toBe('');
    expect(button('Submit wager').disabled).toBe(true);
  });

  it('accepts $0, but nothing over the score', () => {
    render(show(lastTrumpet('lastTrumpetWager')));
    type('Wager', '801');
    expect(button('Submit wager').disabled).toBe(true);
    type('Wager', '0');
    fireEvent.click(button('Submit wager'));
    expect(submitLastTrumpetWager).toHaveBeenCalledExactlyOnceWith('ABC234', 'ann', 0);
  });

  it("cannot replace a teammate's answer with a blank one", () => {
    const game = lastTrumpet('lastTrumpetAnswer');
    game.myLastTrumpet = { wager: 100, wagerBy: 'ann', answer: 'first try', answerBy: 'abe' };
    render(show(game));
    expect(screen.queryByText('Submitted answer: first try, by Abe')).not.toBeNull();
    type('Your answer', '  ');
    expect(button('Change answer').disabled).toBe(true);
    type('Your answer', 'better');
    fireEvent.click(button('Change answer'));
    expect(submitLastTrumpetAnswer).toHaveBeenCalledExactlyOnceWith('ABC234', 'ann', 'better');
  });
});
