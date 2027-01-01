import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { peek, resetFakeRtdb, seed } from '@/test/fake-rtdb';
import { CODE, HOST, makeGame, usedCells } from '@/test/fixtures';

import {
  acknowledgeBuzz,
  adjustTeamScore,
  anotherRound,
  buzz,
  dismissRevealedClue,
  judgeBuzz,
  judgeDoublePortion,
  judgeLastTrumpet,
  kickGhost,
  lockLastTrumpetAnswers,
  lockLastTrumpetWagers,
  maxDoublePortionWager,
  openBuzzing,
  openCell,
  playAgain,
  revealDoublePortionClue,
  revealSkip,
  setBuzzHandicapMaxSeconds,
  setBuzzOnReveal,
  setDoublePortionWager,
  setSlowBuzzDiscount,
  startLastTrumpet,
  submitLastTrumpetAnswer,
  submitLastTrumpetWager,
  undoLast,
} from './game';
import { markSetCluesDisplayed } from './sets-api';
import type { GameState } from './types';

vi.mock('firebase/database', () => import('@/test/fake-rtdb'));
vi.mock('./firebase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./firebase')>()),
  getRtdb: () => ({}),
}));
vi.mock('./sets-api', () => ({ markSetCluesDisplayed: vi.fn(async () => undefined) }));

const game = () => peek<GameState>(`games/${CODE}`);
const scores = () => [game().teams.team1.score, game().teams.team2.score];
const start = (state: GameState) => seed(`games/${CODE}`, state);

/** In round 1, rows 0 to 4 are worth $200 to $1000. */
const open = (row = 0, cat = 0) => openCell(CODE, HOST, 'round1', cat, row);
const openDoublePortion = () => open(4, 5);
const answer = async (uid: string, correct: boolean) => {
  await buzz(CODE, uid);
  await acknowledgeBuzz(CODE, HOST);
  await judgeBuzz(CODE, HOST, correct);
};

beforeEach(() => {
  resetFakeRtdb();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('opening a clue', () => {
  it('shows the clue, records it as displayed and clears old conferral', async () => {
    start(makeGame());
    seed(`confer/${CODE}/team1/ann`, { text: 'old' });
    await open(1, 2);

    expect(game().public.currentClue).toMatchObject({ text: 'round1 clue 2:1', value: 400, doublePortion: false });
    expect(markSetCluesDisplayed).toHaveBeenCalledWith('set1', ['round1:2:1']);
    expect(peek(`confer/${CODE}`)).toBeNull();
  });

  it.each([
    { name: 'on reveal', buzzOnReveal: true, buzzOnDelay: false, phase: 'buzzOpen', opensAt: undefined },
    { name: 'when the host opens it', buzzOnReveal: false, buzzOnDelay: false, phase: 'clue', opensAt: undefined },
    { name: 'after a delay', buzzOnReveal: false, buzzOnDelay: true, phase: 'clue', opensAt: 1_005_000 },
  ])('opens buzzing $name', async ({ buzzOnReveal, buzzOnDelay, phase, opensAt }) => {
    vi.useFakeTimers({ now: 1_000_000 });
    const state = makeGame();
    Object.assign(state.meta, { buzzOnReveal, buzzOnDelay });
    start(state);
    await open();

    expect(game().meta.phase).toBe(phase);
    expect(game().public.buzzOpensAt).toBe(opensAt);
  });

  it('rejects a used cell, a second open clue and anyone but the host', async () => {
    const state = makeGame();
    state.public.used = { 'round1:0:1': true };
    start(state);

    await expect(open(1)).rejects.toThrow('already been used');
    await expect(openCell(CODE, 'ann', 'round1', 0, 0)).rejects.toThrow('Only the host');
    await open(0);
    await expect(open(2)).rejects.toThrow('already active');
  });
});

describe('buzzing', () => {
  it('keeps the first buzz', async () => {
    start(makeGame());
    await open();
    await buzz(CODE, 'bob');
    await buzz(CODE, 'ann');
    expect(game().public.buzz).toMatchObject({ playerId: 'bob', teamId: 'team2' });
  });

  it('is refused until buzzing opens', async () => {
    const state = makeGame();
    state.meta.buzzOnReveal = false;
    start(state);
    await open();
    await expect(buzz(CODE, 'ann')).rejects.toThrow('not open');

    await openBuzzing(CODE, HOST);
    await buzz(CODE, 'ann');
    expect(game().public.buzz?.playerId).toBe('ann');
  });

  it('locks out the whole team after a wrong answer', async () => {
    start(makeGame());
    await open();
    await answer('ann', false);
    await expect(buzz(CODE, 'abe')).rejects.toThrow('locked out');
    await buzz(CODE, 'bob');
    expect(game().public.buzz?.playerId).toBe('bob');
  });
});

describe('judging a regular clue', () => {
  it('adds the value, gives control to the player who answered and uses up the cell', async () => {
    start(makeGame());
    await open(2);
    await answer('bob', true);

    expect(scores()).toEqual([0, 600]);
    expect(game().public.controlPlayerId).toBe('bob');
    expect(game().public.used).toEqual({ 'round1:0:2': true });
    expect(game().public.currentClue).toBeUndefined();
    expect(game().meta.phase).toBe('board');
  });

  it('takes the value away after a wrong answer and reopens buzzing', async () => {
    start(makeGame({ team1: 1000 }));
    await open(1);
    await answer('ann', false);

    expect(scores()).toEqual([600, 0]);
    expect(game().meta.phase).toBe('buzzOpen');
    expect(game().public.buzz).toBeUndefined();
    expect(game().public.controlPlayerId).toBe('ann');
  });

  it.each([
    { before: 0, after: 0 },
    { before: 300, after: 0 },
    { before: 1000, after: 0 },
    { before: 1200, after: 200 },
  ])('never drops a score below $0: missing a $1000 clue takes $before to $after', async ({ before, after }) => {
    start(makeGame({ team1: before }));
    await open(4);
    await answer('ann', false);
    expect(game().teams.team1.score).toBe(after);
  });

  it('ignores a repeated tap once another team has buzzed', async () => {
    start(makeGame({ team1: 1000, team2: 1000 }));
    await open();
    await buzz(CODE, 'ann');
    const seen = game().public.buzz!;
    await judgeBuzz(CODE, HOST, false, seen);
    const after = scores();
    await buzz(CODE, 'bob');

    seed(`confer/${CODE}/team1/ann`, { text: 'kept' });
    await judgeBuzz(CODE, HOST, true, seen);
    expect(scores()).toEqual(after);
    expect(game().public.buzz?.playerId).toBe('bob');
    expect(peek(`confer/${CODE}/team1/ann`)).not.toBeNull();
  });

  it('needs a buzz', async () => {
    start(makeGame());
    await open();
    await expect(judgeBuzz(CODE, HOST, true)).rejects.toThrow('No team has buzzed');
  });
});

describe('smaller penalty for slower buzzes', () => {
  const wait = (ms: number) => vi.advanceTimersByTime(ms);

  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
  });

  it('takes less for a slow wrong answer, but pays a slow correct answer in full', async () => {
    start(makeGame({ team1: 2000 }));
    await open(4);
    wait(3000);
    await buzz(CODE, 'ann');
    // Time spent answering does not count.
    wait(10_000);
    await judgeBuzz(CODE, HOST, false);
    expect(scores()).toEqual([1300, 0]);

    await answer('bob', true);
    expect(scores()).toEqual([1300, 1000]);
  });

  it('pauses while someone answers, then carries on when buzzing reopens', async () => {
    start(makeGame({ team1: 2000, team2: 2000 }));
    await open(4);
    wait(1500);
    await buzz(CODE, 'ann');
    wait(10_000);
    await judgeBuzz(CODE, HOST, false);
    wait(1500);
    await answer('bob', false);
    expect(scores()).toEqual([1100, 1300]);
  });

  it('starts at the full cost again on the next clue', async () => {
    start(makeGame({ team1: 2000, team2: 2000 }));
    await open(4);
    wait(3000);
    await answer('ann', false);
    await answer('bob', true);
    await open(4, 1);
    await answer('bob', false);
    expect(scores()).toEqual([1300, 2000]);
  });

  it.each([
    { name: 'opens buzzing', openNow: () => openBuzzing(CODE, HOST) },
    { name: 'turns on buzzing on reveal', openNow: () => setBuzzOnReveal(CODE, HOST, true) },
  ])('starts the clock when the host $name, not when the clue appears', async ({ openNow }) => {
    const state = makeGame({ team1: 2000 });
    state.meta.buzzOnReveal = false;
    start(state);
    await open(4);
    expect(game().public.buzzOpenedAt).toBeUndefined();
    wait(8000);
    await openNow();
    wait(1000);
    await answer('ann', false);
    expect(scores()).toEqual([1100, 0]);
  });

  it('carries on when a removed player held the buzz', async () => {
    const state = makeGame({ team2: 2000 });
    state.players.abe.connected = false;
    start(state);
    await open(4);
    wait(2000);
    await buzz(CODE, 'abe');
    await acknowledgeBuzz(CODE, HOST);
    wait(5000);
    await kickGhost(CODE, HOST, 'abe');
    wait(1000);
    await answer('bob', false);
    expect(scores()).toEqual([0, 1300]);
  });

  it('refunds the smaller penalty for another round, which starts at the lowest cost', async () => {
    start(makeGame({ team1: 2000, team2: 2000 }));
    await open(4);
    wait(1000);
    await answer('ann', false);
    wait(1000);
    await answer('bob', false);
    expect(scores()).toEqual([1100, 1200]);

    await anotherRound(CODE, HOST);
    expect(scores()).toEqual([2000, 2000]);
    await answer('ann', false);
    await answer('bob', false);
    expect(scores()).toEqual([1500, 1500]);
  });

  it.each([true, false])('costs the same when judged again after undoing (first judged correct: %s)', async (first) => {
    start(makeGame({ team1: 2000 }));
    await open(4);
    wait(2000);
    await answer('ann', first);
    wait(9000);
    await undoLast(CODE, HOST);
    await judgeBuzz(CODE, HOST, false);
    expect(scores()).toEqual([1200, 0]);
  });

  it('does not go back up when undo reopens buzzing', async () => {
    start(makeGame({ team1: 2000 }));
    await open(4);
    wait(3000);
    await revealSkip(CODE, HOST);
    await undoLast(CODE, HOST);
    await answer('ann', false);
    expect(scores()).toEqual([1300, 0]);
  });

  it('can be turned off, by the host only', async () => {
    start(makeGame({ team1: 2000 }));
    await expect(setSlowBuzzDiscount(CODE, 'ann', false)).rejects.toThrow('Only the host');
    await open(4);
    wait(5000);
    await buzz(CODE, 'ann');
    await setSlowBuzzDiscount(CODE, HOST, false);
    await judgeBuzz(CODE, HOST, false);
    expect(scores()).toEqual([1000, 0]);
  });
});

describe('extra wait for top players', () => {
  it('counts correct buzz-ins only, and applies from the next clue', async () => {
    const state = makeGame();
    state.public.correctBuzzes = { ann: 1 };
    start(state);
    await open(0);
    await answer('bob', false);
    await answer('ann', true);
    expect(game().public.correctBuzzes).toEqual({ ann: 2 });
    expect(game().public.buzzHandicaps).toBeUndefined();

    await openDoublePortion();
    await setDoublePortionWager(CODE, 'ann', 100);
    await revealDoublePortionClue(CODE, HOST);
    await judgeDoublePortion(CODE, HOST, true);
    expect(game().public.correctBuzzes).toEqual({ ann: 2 });

    await open(1);
    expect(game().public.buzzHandicaps).toEqual({ ann: 100 });
    await answer('bob', false);
    expect(game().public.buzzHandicaps).toEqual({ ann: 100 });
  });

  it('takes the count back on undo', async () => {
    start(makeGame());
    await open(0);
    await answer('ann', true);
    await undoLast(CODE, HOST);
    expect(game().public.correctBuzzes).toBeUndefined();

    await judgeBuzz(CODE, HOST, true);
    expect(game().public.correctBuzzes).toEqual({ ann: 1 });
  });

  it('uses the limit set by the host', async () => {
    const state = makeGame();
    state.public.correctBuzzes = { ann: 40 };
    start(state);
    await expect(setBuzzHandicapMaxSeconds(CODE, 'ann', 0)).rejects.toThrow('Only the host');
    await setBuzzHandicapMaxSeconds(CODE, HOST, 1.5);
    await open();
    expect(game().public.buzzHandicaps).toEqual({ ann: 1500 });
  });

  it('forgets a removed player', async () => {
    const state = makeGame();
    state.public.correctBuzzes = { ann: 1, abe: 5 };
    state.public.buzzHandicaps = { abe: 200 };
    state.players.abe.connected = false;
    start(state);
    await kickGhost(CODE, HOST, 'abe');
    expect(game().public.correctBuzzes).toEqual({ ann: 1 });
    expect(game().public.buzzHandicaps).toBeUndefined();
  });
});

describe('another round', () => {
  it('refunds only what each team lost and lets everyone buzz again', async () => {
    start(makeGame({ team1: 0, team2: 300 }));
    await open(1);
    await answer('ann', false);
    await answer('bob', false);
    expect(scores()).toEqual([0, 0]);

    await anotherRound(CODE, HOST);
    expect(scores()).toEqual([0, 300]);
    await buzz(CODE, 'ann');
    expect(game().public.buzz?.playerId).toBe('ann');
  });

  it('refunds the latest loss when a clue goes around twice, and again on the next clue', async () => {
    start(makeGame({ team1: 1000, team2: 100 }));
    for (const row of [4, 0]) {
      await open(row);
      for (let pass = 0; pass < 2; pass += 1) {
        await answer('ann', false);
        await answer('bob', false);
        await anotherRound(CODE, HOST);
        expect(scores()).toEqual([1000, 100]);
      }
      await revealSkip(CODE, HOST);
      await dismissRevealedClue(CODE, HOST);
    }
  });

  it('refunds the full value in games saved before losses were tracked', async () => {
    start(makeGame({ team1: 500, team2: 500 }));
    await open();
    await answer('ann', false);
    await answer('bob', false);
    seed(`games/${CODE}/public/deductions`, null);
    await anotherRound(CODE, HOST);
    expect(scores()).toEqual([500, 500]);
  });

  it('waits for every team and is not available in free-for-all', async () => {
    start(makeGame());
    await open();
    await answer('ann', false);
    await expect(anotherRound(CODE, HOST)).rejects.toThrow('Every remaining team');

    seed(`games/${CODE}/meta/mode`, 'ffa');
    await expect(anotherRound(CODE, HOST)).rejects.toThrow('only available in team mode');
  });
});

describe('undo', () => {
  it('restores the exact score after a loss was cut off at $0', async () => {
    start(makeGame({ team1: 300 }));
    await open(4);
    await answer('ann', false);
    expect(scores()).toEqual([0, 0]);

    await undoLast(CODE, HOST);
    expect(scores()).toEqual([300, 0]);
    expect(game().meta.phase).toBe('answering');
    expect(game().public.buzz?.playerId).toBe('ann');
    expect(game().public.guessed).toBeUndefined();
  });

  it('brings back a clue that was judged correct', async () => {
    start(makeGame({ team2: 100 }));
    await open();
    await answer('bob', true);
    await undoLast(CODE, HOST);

    expect(scores()).toEqual([0, 100]);
    expect(game().public.currentClue?.text).toBe('round1 clue 0:0');
    expect(game().public.used).toBeUndefined();
    expect(game().public.controlPlayerId).toBe('ann');
  });

  it('takes back the refund from another round', async () => {
    start(makeGame({ team1: 500, team2: 100 }));
    await open();
    await answer('ann', false);
    await answer('bob', false);
    await anotherRound(CODE, HOST);
    await undoLast(CODE, HOST);
    expect(scores()).toEqual([300, 0]);

    await anotherRound(CODE, HOST);
    expect(scores()).toEqual([500, 100]);
  });

  it('returns to round 1 when its last clue is undone', async () => {
    const state = makeGame();
    state.public.used = usedCells('round1', 'round1:0:0');
    start(state);
    await open();
    await answer('ann', true);
    expect(game().meta.round).toBe('round2');
    await undoLast(CODE, HOST);
    expect(game().meta.round).toBe('round1');
  });

  it('only goes back one step', async () => {
    start(makeGame({ team1: 1000, team2: 1000 }));
    await open();
    await answer('ann', false);
    await answer('bob', false);
    await undoLast(CODE, HOST);
    await undoLast(CODE, HOST);
    expect(scores()).toEqual([800, 1000]);
  });
});

describe('adjusting a score', () => {
  it('adds or takes away points, but never goes below $0', async () => {
    start(makeGame({ team1: 800, team2: 400 }));
    await adjustTeamScore(CODE, HOST, 'team1', -200);
    await adjustTeamScore(CODE, HOST, 'team2', 150);
    expect(scores()).toEqual([600, 550]);
    await adjustTeamScore(CODE, HOST, 'team1', -5000);
    expect(scores()).toEqual([0, 550]);
  });

  it('is kept when an earlier judgment is undone', async () => {
    start(makeGame({ team1: 800, team2: 400 }));
    await open();
    await answer('ann', true);
    await adjustTeamScore(CODE, HOST, 'team2', 100);
    await adjustTeamScore(CODE, HOST, 'team1', -300);
    expect(scores()).toEqual([700, 500]);
    await undoLast(CODE, HOST);
    expect(scores()).toEqual([500, 500]);
  });

  it('is for the host only, in whole points, and not while wagers depend on it', async () => {
    start(makeGame({ team1: 800, team2: 400 }));
    await expect(adjustTeamScore(CODE, 'ann', 'team1', 100)).rejects.toThrow('Only the host');
    await expect(adjustTeamScore(CODE, HOST, 'team1', 0.5)).rejects.toThrow('whole number');
    await expect(adjustTeamScore(CODE, HOST, 'team9', 100)).rejects.toThrow('Team not found');
    await startLastTrumpet(CODE, HOST);
    await expect(adjustTeamScore(CODE, HOST, 'team1', 100)).rejects.toThrow('right now');
    expect(scores()).toEqual([800, 400]);
  });
});

describe('revealing the answer', () => {
  it('shows the answer without changing scores, then returns to the board', async () => {
    start(makeGame({ team1: 400 }));
    await open();
    await revealSkip(CODE, HOST);
    expect(game().meta.phase).toBe('answerRevealed');
    expect(game().public.revealedAnswer).toBe('round1 answer 0:0');
    expect(scores()).toEqual([400, 0]);

    await dismissRevealedClue(CODE, HOST);
    expect(game().meta.phase).toBe('board');
    expect(game().public.revealedAnswer).toBeUndefined();
    expect(game().public.used).toEqual({ 'round1:0:0': true });
  });
});

describe('moving to round 2', () => {
  it('gives control to a connected player on the lowest team', async () => {
    const state = makeGame({ team1: 100, team2: 1000 });
    state.public.used = usedCells('round1', 'round1:0:0');
    state.players.ann.connected = false;
    start(state);
    await open();
    await answer('bob', true);

    expect(game().meta.round).toBe('round2');
    expect(game().public.controlPlayerId).toBe('abe');
  });
});

describe('Double Portion', () => {
  it('allows a wager up to the highest value of the round, or the score if that is more', () => {
    expect(maxDoublePortionWager(0, 'round1')).toBe(1000);
    expect(maxDoublePortionWager(0, 'round2')).toBe(2000);
    expect(maxDoublePortionWager(2600, 'round2')).toBe(2600);
  });

  it('keeps the clue off the public board until a wager is placed', async () => {
    start(makeGame());
    await openDoublePortion();
    expect(game().meta.phase).toBe('doublePortion');
    expect(game().public.currentClue?.text).toBe('');

    await revealDoublePortionClue(CODE, HOST);
    expect(game().public.currentClue?.text).toBe('');
    await expect(judgeDoublePortion(CODE, HOST, true)).rejects.toThrow('Set a wager');

    await setDoublePortionWager(CODE, 'ann', 500);
    await expect(judgeDoublePortion(CODE, HOST, true)).rejects.toThrow('Wait for the clue');
    await revealDoublePortionClue(CODE, HOST);
    expect(game().public.currentClue?.text).toBe('round1 clue 5:4');
  });

  it.each([
    { score: 0, wager: 5000, placed: 1000 },
    { score: 3000, wager: 5000, placed: 3000 },
    { score: 3000, wager: 1, placed: 5 },
    { score: 3000, wager: 250.9, placed: 250 },
  ])('with a score of $score, a wager of $wager becomes $placed', async ({ score, wager, placed }) => {
    start(makeGame({ team1: score }));
    await openDoublePortion();
    await setDoublePortionWager(CODE, 'ann', wager);
    expect(game().public.doublePortionWager).toBe(placed);
  });

  it('accepts one wager, from the controlling player or the host', async () => {
    start(makeGame());
    await openDoublePortion();
    await expect(setDoublePortionWager(CODE, 'abe', 100)).rejects.toThrow('Only the controlling player');
    await setDoublePortionWager(CODE, HOST, 100);
    await expect(setDoublePortionWager(CODE, 'ann', 200)).rejects.toThrow('locked');
  });

  it.each([
    { before: 400, correct: true, after: 1400 },
    { before: 400, correct: false, after: 0 },
    { before: 2500, correct: false, after: 1500 },
  ])('a wager of 1000 judged correct=$correct takes $before to $after', async ({ before, correct, after }) => {
    start(makeGame({ team1: before }));
    await openDoublePortion();
    await setDoublePortionWager(CODE, 'ann', 1000);
    await revealDoublePortionClue(CODE, HOST);
    await judgeDoublePortion(CODE, HOST, correct);

    expect(game().teams.team1.score).toBe(after);
    expect(game().meta.phase).toBe('board');
    expect(game().public.used).toEqual({ 'round1:5:4': true });

    await undoLast(CODE, HOST);
    expect(game().teams.team1.score).toBe(before);
  });
});

describe('The Last Trumpet', () => {
  it('uses the text the room was created with, even if the saved set was edited since', async () => {
    start(makeGame({ team1: 1000 }));
    await startLastTrumpet(CODE, HOST, { category: 'Edited category', clue: 'Half-typed' });
    expect(game().public.lastTrumpetCategory).toBe('Finale');
    await lockLastTrumpetWagers(CODE, HOST, 'Half-typed');
    expect(game().public.lastTrumpetClue).toBe('final clue');
  });

  it('plays from wagers to the end, lowest score first', async () => {
    start(makeGame({ team1: 1000, team2: 400 }));
    await startLastTrumpet(CODE, HOST);
    expect(game().public.lastTrumpetCategory).toBe('Finale');
    expect(game().public.lastTrumpetClue).toBeUndefined();

    await submitLastTrumpetWager(CODE, 'ann', 600);
    await submitLastTrumpetWager(CODE, 'bob', 9999);
    await expect(submitLastTrumpetAnswer(CODE, 'ann', 'early')).rejects.toThrow('not accepting answers');

    await lockLastTrumpetWagers(CODE, HOST);
    expect(game().public.lastTrumpetClue).toBe('final clue');
    await expect(submitLastTrumpetWager(CODE, 'ann', 1)).rejects.toThrow('locked');
    await submitLastTrumpetAnswer(CODE, 'ann', 'A');

    await lockLastTrumpetAnswers(CODE, HOST);
    expect(game().public.revealQueue).toEqual([
      { teamId: 'team2', wager: 400, answer: '', judged: 'pending' },
      { teamId: 'team1', wager: 600, answer: 'A', judged: 'pending' },
    ]);

    await judgeLastTrumpet(CODE, HOST, false);
    expect(scores()).toEqual([1000, 0]);
    expect(game().meta.phase).toBe('lastTrumpetReveal');
    await judgeLastTrumpet(CODE, HOST, true);
    expect(scores()).toEqual([1600, 0]);
    expect(game().meta.phase).toBe('ended');

    // A repeated tap after the last team changes nothing.
    await judgeLastTrumpet(CODE, HOST, true);
    expect(scores()).toEqual([1600, 0]);
  });

  it('judges each team once when a tap is repeated', async () => {
    start(makeGame({ team1: 1000, team2: 400 }));
    await startLastTrumpet(CODE, HOST);
    await submitLastTrumpetWager(CODE, 'ann', 600);
    await submitLastTrumpetWager(CODE, 'bob', 400);
    await lockLastTrumpetWagers(CODE, HOST);
    await lockLastTrumpetAnswers(CODE, HOST);

    await judgeLastTrumpet(CODE, HOST, false, 0);
    await judgeLastTrumpet(CODE, HOST, false, 0);
    expect(scores()).toEqual([1000, 0]);
    expect(game().public.revealIndex).toBe(1);
  });

  it('leaves out teams with no points', async () => {
    start(makeGame({ team1: 200, team2: 0 }));
    await startLastTrumpet(CODE, HOST);
    expect(Object.keys(game().lastTrumpet)).toEqual(['team1']);
    await expect(submitLastTrumpetWager(CODE, 'bob', 0)).rejects.toThrow('sits out');

    await lockLastTrumpetWagers(CODE, HOST);
    await lockLastTrumpetAnswers(CODE, HOST);
    expect(game().public.revealQueue.map((entry) => entry.teamId)).toEqual(['team1']);
  });

  it('cannot start twice', async () => {
    start(makeGame({ team1: 200 }));
    await startLastTrumpet(CODE, HOST);
    await expect(startLastTrumpet(CODE, HOST)).rejects.toThrow('cannot start');
  });
});

it('moves to round 2 after the last clue of a five-category round', async () => {
  const state = makeGame({}, 5);
  state.public.used = usedCells('round1', 'round1:0:0', 5);
  start(state);
  await open();
  await answer('ann', true);
  expect(game().meta.round).toBe('round2');
});

describe('playing again', () => {
  it('keeps Double Portions in the five categories of a shorter game', async () => {
    start(makeGame({}, 5));
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    await playAgain(CODE, HOST);
    expect(Object.keys(game().hostOnly?.doublePortion ?? {}).sort()).toEqual([
      'round1:4:4',
      'round2:4:3',
      'round2:4:4',
    ]);
  });

  it('resets scores and the board, and picks new Double Portions', async () => {
    const state = makeGame({ team1: 1000, team2: 400 });
    state.meta.phase = 'ended';
    state.meta.round = 'round2';
    state.public.used = usedCells('round1');
    state.public.correctBuzzes = { ann: 3 };
    state.public.buzzHandicaps = { ann: 150 };
    start(state);
    await playAgain(CODE, HOST);

    expect(scores()).toEqual([0, 0]);
    expect(game().meta).toMatchObject({ phase: 'board', round: 'round1' });
    expect(game().public.used).toBeUndefined();
    expect(game().public.correctBuzzes).toBeUndefined();
    expect(game().public.buzzHandicaps).toBeUndefined();
    const cells = Object.keys(game().hostOnly?.doublePortion ?? {});
    expect(cells.filter((key) => key.startsWith('round1:'))).toHaveLength(1);
    expect(cells.filter((key) => key.startsWith('round2:'))).toHaveLength(2);
  });
});
