import { describe, expect, it } from 'vitest';

import { makeGame } from '@/test/fixtures';

import {
  buzzHandicaps,
  canStartLastTrumpet,
  clampBuzzCooldownSeconds,
  clampBuzzDelaySeconds,
  clampBuzzHandicapSeconds,
  clueCategory,
  doublePortionClueHidden,
  formatMoney,
  generateRoomCode,
  isLastTrumpetPhase,
  isPlacedWager,
  wrongAnswerCost,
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

  it.each([[-1, 0], [0, 0], [0.34, 0.3], ['0.7', 0.7], [99, 2], [undefined, 0.5]])(
    'a longest extra wait of %s becomes %s',
    (input, expected) => {
      expect(clampBuzzHandicapSeconds(input)).toBe(expected);
    },
  );
});

describe('cost of a wrong answer', () => {
  /** Ann buzzes on a $1000 clue, this many ms after buzzing opened. */
  function buzzedAfter(ms: number) {
    const game = makeGame();
    game.public.currentClue = { round: 'round1', cat: 0, row: 4, text: 'clue', value: 1000, doublePortion: false };
    game.public.buzzOpenedAt = 1_000_000;
    game.public.buzz = { teamId: 'team1', playerId: 'ann', at: 1_000_000 + ms };
    return game;
  }
  const cost = ({ meta, public: gamePublic }: ReturnType<typeof makeGame>) => wrongAnswerCost(meta, gamePublic);

  it.each([[-500, 1000], [0, 1000], [999, 1000], [1000, 900], [3500, 700], [4999, 600], [5000, 500], [60_000, 500]])(
    'after %s ms is $%s of $1000',
    (ms, expected) => {
      expect(cost(buzzedAfter(ms))).toBe(expected);
    },
  );

  it('counts the time buzzing was open before the last wrong answer', () => {
    const game = buzzedAfter(1500);
    game.public.buzzOpenMsBefore = 1500;
    expect(cost(game)).toBe(700);
  });

  it('is the same for a player with an extra wait', () => {
    const game = buzzedAfter(2000);
    game.public.buzzHandicaps = { ann: 2000 };
    expect(cost(game)).toBe(800);
  });

  it('is the full value when turned off, or when the setting or opening time was never saved', () => {
    const off = buzzedAfter(5000);
    off.meta.slowBuzzDiscount = false;
    expect(cost(off)).toBe(1000);

    const oldRoom = buzzedAfter(5000);
    Reflect.deleteProperty(oldRoom.meta, 'slowBuzzDiscount');
    expect(cost(oldRoom)).toBe(1000);

    const noOpening = buzzedAfter(5000);
    Reflect.deleteProperty(noOpening.public, 'buzzOpenedAt');
    expect(cost(noOpening)).toBe(1000);
  });
});

describe('extra wait for top players', () => {
  /** One team per list of correct buzz-ins, with players named p<team>_<index>. */
  function gameWith(...teams: number[][]) {
    const game = makeGame();
    game.players = {};
    game.teams = {};
    game.public.correctBuzzes = {};
    teams.forEach((counts, team) => {
      const teamId = `team${team}`;
      game.teams[teamId] = { name: teamId, color: '#fff', score: 0, memberUids: {} };
      counts.forEach((count, index) => {
        const uid = `p${team}_${index}`;
        game.players[uid] = { name: uid, teamId, connected: true };
        game.teams[teamId].memberUids[uid] = true;
        game.public.correctBuzzes![uid] = count;
      });
    });
    return game;
  }

  it.each<[string, number[][], Record<string, number>]>([
    ['is 0.1 seconds per answer above the team average', [[6, 1, 0, 1]], { p0_0: 400 }],
    ['ignores a part of an answer above the average', [[1, 0], [4, 1, 0]], { p1_0: 200 }],
    ['stops at the limit', [[20, 0]], { p0_0: 500 }],
    ['is nothing when teammates are equal', [[4, 4], [0, 0]], {}],
    ['is nothing for a one-person team, however far ahead', [[9], [0, 0]], {}],
  ])('%s', (_, teams, expected) => {
    expect(buzzHandicaps(gameWith(...teams))).toEqual(expected);
  });

  it('leaves disconnected teammates out of the average', () => {
    const game = gameWith([3, 0]);
    game.players.p0_1.connected = false;
    expect(buzzHandicaps(game)).toEqual({});
  });

  it('is the same for a top player who is disconnected when the clue opens', () => {
    const game = gameWith([6, 0]);
    expect(buzzHandicaps(game)).toEqual({ p0_0: 300 });
    game.players.p0_0.connected = false;
    expect(buzzHandicaps(game)).toEqual({ p0_0: 300 });
  });

  it('is nothing for a team with nobody connected', () => {
    const game = gameWith([3, 0]);
    game.players.p0_0.connected = false;
    game.players.p0_1.connected = false;
    expect(buzzHandicaps(game)).toEqual({});
  });

  it('is off in free-for-all and when the limit is 0', () => {
    const freeForAll = gameWith([6, 0]);
    freeForAll.meta.mode = 'ffa';
    expect(buzzHandicaps(freeForAll)).toEqual({});
    const off = gameWith([6, 0]);
    off.meta.buzzHandicapMaxSeconds = 0;
    expect(buzzHandicaps(off)).toEqual({});
  });

  it('works in games saved before it existed', () => {
    const game = makeGame();
    Reflect.deleteProperty(game.meta, 'buzzHandicapMaxSeconds');
    expect(buzzHandicaps(game)).toEqual({});
  });

  it('always leaves someone on each team with no wait', () => {
    for (let a = 0; a < 7; a += 1) {
      for (let b = 0; b < 7; b += 1) {
        for (let c = 0; c < 7; c += 1) {
          const waits = buzzHandicaps(gameWith([a, b, c], [c, a]));
          expect(['p0_0', 'p0_1', 'p0_2'].some((uid) => !waits[uid])).toBe(true);
          expect(['p1_0', 'p1_1'].some((uid) => !waits[uid])).toBe(true);
        }
      }
    }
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
