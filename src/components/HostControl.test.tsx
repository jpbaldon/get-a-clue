// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MIN_LOCK_MS } from '@/hooks/useGameAction';
import {
  adjustTeamScore,
  judgeBuzz,
  judgeLastTrumpet,
  lockLastTrumpetWagers,
  openBuzzing,
  setBuzzCooldownSeconds,
  undoLast,
} from '@/lib/game';
import type { GameState } from '@/lib/types';
import { CODE, completeSet, HOST, makeGame } from '@/test/fixtures';

import { HostControl } from './HostControl';

vi.mock('@/lib/game', async (importOriginal) => {
  const done = () => vi.fn(async () => undefined);
  return {
    ...(await importOriginal<typeof import('@/lib/game')>()),
    acknowledgeBuzz: done(),
    adjustTeamScore: done(),
    judgeBuzz: done(),
    judgeLastTrumpet: done(),
    lockLastTrumpetWagers: done(),
    openBuzzing: done(),
    revealDoublePortionClue: done(),
    setBuzzCooldownSeconds: done(),
    undoLast: done(),
  };
});

const show = (game: GameState) => <HostControl code={CODE} hostId={HOST} game={game} setData={completeSet()} />;
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const tap = (name: string | RegExp) => fireEvent.click(button(name));
const passLock = () => act(() => vi.advanceTimersByTimeAsync(MIN_LOCK_MS));

/** A regular $200 clue, before buzzing opens. */
function clueGame(): GameState {
  const game = makeGame({ team1: 800, team2: 400 });
  game.meta.phase = 'clue';
  game.public.currentClue = { round: 'round1', cat: 0, row: 0, text: 'round1 clue 0:0', value: 200, doublePortion: false };
  return game;
}

function answeringGame(): GameState {
  const game = clueGame();
  game.meta.phase = 'answering';
  game.public.buzz = { teamId: 'team2', playerId: 'bob', at: 5 };
  return game;
}

function doublePortionGame(): GameState {
  const game = makeGame();
  game.meta.phase = 'doublePortion';
  game.public.currentClue = { round: 'round1', cat: 5, row: 4, text: '', value: 1000, doublePortion: true };
  return game;
}

function revealGame(): GameState {
  const game = makeGame({ team1: 800, team2: 400 });
  game.meta.phase = 'lastTrumpetReveal';
  game.public.revealQueue = [
    { teamId: 'team2', wager: 100, answer: 'a guess', judged: 'pending' },
    { teamId: 'team1', wager: 100, answer: '', judged: 'pending' },
  ];
  return game;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('during a clue', () => {
  it('keeps Correct and Incorrect in place, but only enables them after a buzz', () => {
    const { rerender } = render(show(clueGame()));
    expect(button('Correct').disabled).toBe(true);
    expect(button('Incorrect').disabled).toBe(true);
    expect(button('Open buzzing').disabled).toBe(false);

    rerender(show(answeringGame()));
    expect(button('Correct').disabled).toBe(false);
    expect(button('Incorrect').disabled).toBe(false);
    expect(button('Open buzzing').disabled).toBe(true);
    expect(screen.queryByText('Bob is answering for Team 2')).not.toBeNull();
  });

  it('judges the buzz on screen once when tapped twice', async () => {
    const game = answeringGame();
    render(show(game));
    tap('Incorrect');
    tap('Correct');
    await passLock();
    expect(judgeBuzz).toHaveBeenCalledExactlyOnceWith(CODE, HOST, false, game.public.buzz);
  });

  it('does not put Back to board where Reveal/skip was', () => {
    const game = clueGame();
    game.meta.phase = 'answerRevealed';
    game.public.revealedAnswer = 'round1 answer 0:0';
    render(show(game));
    expect(button('Back to board').disabled).toBe(false);
    expect(button('Reveal/skip').disabled).toBe(true);
    expect(button('Correct').disabled).toBe(true);
  });

  it('offers another round once every team has guessed', () => {
    const game = clueGame();
    game.meta.phase = 'buzzOpen';
    game.public.guessed = { team1: true };
    const { rerender } = render(show(game));
    expect(screen.queryByRole('button', { name: 'Another round' })).toBeNull();

    const all = structuredClone(game);
    all.public.guessed = { team1: true, team2: true };
    rerender(show(all));
    expect(button('Another round').disabled).toBe(false);
  });

  it('shows why an action failed', async () => {
    vi.mocked(judgeBuzz).mockRejectedValueOnce(new Error('Room not found.'));
    render(show(answeringGame()));
    tap('Correct');
    await passLock();
    expect(screen.getByRole('alert').textContent).toContain('Room not found.');
    tap('Dismiss');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Double Portion', () => {
  it('hides the clue and answer until the wager is in', () => {
    const game = doublePortionGame();
    const { rerender } = render(show(game));
    expect(document.body.textContent).not.toMatch(/round1 (clue|answer) 5:4/);
    expect(button('Correct').disabled).toBe(true);

    const placed = structuredClone(game);
    placed.public.doublePortionWager = 500;
    placed.public.currentClue!.text = 'round1 clue 5:4';
    rerender(show(placed));
    expect(screen.queryByText('round1 clue 5:4')).not.toBeNull();
    expect(screen.queryByText('round1 answer 5:4')).not.toBeNull();
    expect(button('Correct').disabled).toBe(false);
  });

  it('says what to do when the player who has to wager is offline', () => {
    const game = doublePortionGame();
    game.players.ann.connected = false;
    render(show(game));
    expect(screen.queryByText(/Ann is offline/)).not.toBeNull();
    expect(button('Remove Ann').disabled).toBe(false);
  });
});

describe('The Last Trumpet', () => {
  it('asks before locking while a team is missing', async () => {
    const game = makeGame({ team1: 800, team2: 400 });
    game.meta.phase = 'lastTrumpetWager';
    game.lastTrumpet = { team1: { wager: 100, wagerBy: 'ann', answer: '', answerBy: '' } };
    const { rerender } = render(show(game));
    tap('Lock wagers');
    expect(lockLastTrumpetWagers).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Still waiting for Team 2.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lock wagers' }));
    expect(lockLastTrumpetWagers).toHaveBeenCalledTimes(1);
    await passLock();

    const ready = structuredClone(game);
    ready.lastTrumpet.team2 = { wager: 0, wagerBy: 'bob', answer: '', answerBy: '' };
    rerender(show(ready));
    tap('Lock wagers');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(lockLastTrumpetWagers).toHaveBeenCalledTimes(2);
  });

  it('shows the correct answer while judging, and judges the team on screen', () => {
    render(show(revealGame()));
    expect(screen.queryByText('final answer')).not.toBeNull();
    expect(screen.queryByText('a guess')).not.toBeNull();
    tap('Correct');
    expect(judgeLastTrumpet).toHaveBeenCalledExactlyOnceWith(CODE, HOST, true, 0);
  });

  it('survives a reveal with no teams, which the database stores as no queue at all', () => {
    const game = revealGame();
    delete (game.public as Partial<GameState['public']>).revealQueue;
    render(show(game));
    expect(screen.queryByText('There are no answers to judge.')).not.toBeNull();
  });
});

describe('undo', () => {
  it('says what it would take back', () => {
    const game = makeGame();
    const { rerender } = render(show(game));
    expect(button('Undo').disabled).toBe(true);

    game.undo = {
      kind: 'incorrect',
      scores: {},
      lockouts: {},
      guessed: {},
      buzz: { teamId: 'team2', playerId: 'bob', at: 5 },
      controlPlayerId: 'ann',
      used: {},
      phase: 'answering',
      currentClue: null,
      doublePortionWager: null,
      revealedAnswer: null,
    };
    rerender(show(structuredClone(game)));
    expect(button(/^Undo.*Incorrect, Team 2/).disabled).toBe(false);
  });
});

describe('adjusting a score', () => {
  it('asks for confirmation, showing the score before and after', () => {
    render(show(clueGame()));
    tap('Adjust score for Team 1');
    expect(button('Next').disabled).toBe(true);
    tap('Subtract');
    fireEvent.change(screen.getByLabelText('Points'), { target: { value: '200' } });
    tap('Next');
    expect(adjustTeamScore).not.toHaveBeenCalled();
    expect(screen.queryByText('Team 1: $800 → $600')).not.toBeNull();
    tap('Change score');
    expect(adjustTeamScore).toHaveBeenCalledExactlyOnceWith(CODE, HOST, 'team1', -200);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cannot be confirmed while another action is running, which would drop it', async () => {
    let finish = () => {};
    vi.mocked(judgeBuzz).mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(show(answeringGame()));
    tap('Incorrect');
    tap('Adjust score for Team 1');
    fireEvent.change(screen.getByLabelText('Points'), { target: { value: '200' } });
    tap('Next');
    expect(button('Change score').disabled).toBe(true);

    finish();
    await passLock();
    tap('Change score');
    expect(adjustTeamScore).toHaveBeenCalledExactlyOnceWith(CODE, HOST, 'team1', 200);
  });

  it('stays open when a drag from the field ends on the backdrop', () => {
    render(show(clueGame()));
    tap('Adjust score for Team 1');
    const dialog = screen.getByRole('dialog');
    fireEvent.pointerDown(screen.getByLabelText('Points'));
    fireEvent.click(dialog);
    expect(screen.queryByRole('dialog')).not.toBeNull();

    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is not offered while wagers depend on the score', () => {
    const game = makeGame({ team1: 800 });
    game.meta.phase = 'lastTrumpetWager';
    render(show(game));
    expect(screen.queryByRole('button', { name: /Adjust score/ })).toBeNull();
  });
});

describe('game menu', () => {
  it('cannot end the game while another action is running, which would drop it', async () => {
    render(show(answeringGame()));
    tap('Incorrect');
    tap('Game menu');
    tap('End game');
    expect(button('End game').disabled).toBe(true);
    await passLock();
    expect(button('End game').disabled).toBe(false);
  });

  it('holds the buzz settings, and saves every quick change', () => {
    render(show(clueGame()));
    expect(screen.queryByText(/Early-buzz cooldown/)).toBeNull();
    tap('Game menu');
    const cooldown = screen.getByLabelText(/Early-buzz cooldown/);
    fireEvent.change(cooldown, { target: { value: '2' } });
    fireEvent.change(cooldown, { target: { value: '3' } });
    expect(setBuzzCooldownSeconds).toHaveBeenCalledTimes(2);
  });

  it.each([[5, 49], [6, 59]] as const)('with %i categories, counts %i unopened clues after one is used', (count, unopened) => {
    const game = makeGame({ team1: 800 }, count);
    game.public.used = { 'round1:0:0': true };
    render(show(game));
    tap('Game menu');
    tap('Start The Last Trumpet');
    expect(screen.queryByText(new RegExp(`^${unopened} clues were never opened`))).not.toBeNull();
  });

  it('does not start The Last Trumpet when no team can play it', () => {
    render(show(makeGame()));
    tap('Game menu');
    tap('Start The Last Trumpet');
    expect(button('Start The Last Trumpet').disabled).toBe(true);
  });
});

describe('keyboard shortcuts', () => {
  const press = (key: string, init = {}) => fireEvent.keyDown(document.body, { key, ...init });

  it('work only when the button would', async () => {
    const { rerender } = render(show(clueGame()));
    press('c');
    press('u');
    expect(judgeBuzz).not.toHaveBeenCalled();
    expect(undoLast).not.toHaveBeenCalled();
    press('b');
    expect(openBuzzing).toHaveBeenCalledTimes(1);
    await passLock();

    rerender(show(answeringGame()));
    press('c', { repeat: true });
    press('c', { ctrlKey: true });
    expect(judgeBuzz).not.toHaveBeenCalled();
    press('x');
    expect(judgeBuzz).toHaveBeenCalledTimes(1);
  });

  it('are off while a dialog is open', () => {
    render(show(answeringGame()));
    tap('Game menu');
    press('c');
    expect(judgeBuzz).not.toHaveBeenCalled();
  });
});

it('shows the host the Last Trumpet text that players get, not later edits to the saved set', () => {
  const game = makeGame({ team1: 800 });
  game.meta.phase = 'lastTrumpetWager';
  const setData = completeSet();
  setData.lastTrumpet = { category: 'Edited category', clue: 'Half-typed', answer: 'Edited answer' };
  render(<HostControl code={CODE} hostId={HOST} game={game} setData={setData} />);
  expect(screen.getByText(/Finale/)).toBeTruthy();
  expect(screen.getByText('final clue')).toBeTruthy();
  expect(screen.queryByText(/Edited|Half-typed/)).toBeNull();
});
