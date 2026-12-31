import { newQuestionSetDraft, setInPlay } from '@/lib/question-set';
import type { CategoryCount, GameState, QuestionSet, RoundId, Team } from '@/lib/types';

export const CODE = 'ABC234';
export const HOST = 'host';

/** A finished set whose text names its cell, such as `round1 clue 0:2`. All six categories are filled in, whatever the count. */
export function completeSet(categoryCount: CategoryCount = 6): QuestionSet {
  const set = newQuestionSetDraft(HOST);
  (['round1', 'round2'] as const).forEach((round) => {
    set[round].clues = set[round].clues.map((category, cat) =>
      category.map((_, row) => ({
        text: `${round} clue ${cat}:${row}`,
        answer: `${round} answer ${cat}:${row}`,
        doublePortion: false,
      })),
    );
  });
  return {
    ...set,
    id: 'set1',
    title: 'Test Set',
    categoryCount,
    lastTrumpet: { category: 'Finale', clue: 'final clue', answer: 'final answer' },
  };
}

function makeTeam(name: string, memberUids: string[], score = 0): Team {
  return { name, color: '#fff', score, memberUids: Object.fromEntries(memberUids.map((uid) => [uid, true])) };
}

/**
 * Two teams on the round 1 board: ann and abe on team1, bob on team2. Ann has control.
 * The only round 1 Double Portion is the $1000 clue in the last category (5:4 with six categories).
 */
export function makeGame(
  scores: { team1?: number; team2?: number } = {},
  categoryCount: CategoryCount = 6,
): GameState {
  const set = setInPlay(completeSet(categoryCount));
  const at = Date.now();
  return {
    meta: {
      hostId: HOST,
      setId: set.id,
      setTitle: set.title,
      phase: 'board',
      round: 'round1',
      roomCode: CODE,
      maxPlayers: 36,
      mode: 'teams',
      teamCount: 2,
      buzzOnReveal: true,
      buzzOnDelay: false,
      buzzDelaySeconds: 5,
      buzzCooldownSeconds: 1,
      buzzHandicapMaxSeconds: 0.5,
      slowBuzzDiscount: true,
      teamsLocked: false,
      updatedAt: at,
      createdAt: at,
    },
    public: {
      used: {},
      currentClue: null,
      controlPlayerId: 'ann',
      buzz: null,
      buzzOpensAt: null,
      lockouts: {},
      guessed: {},
      doublePortionWager: null,
      lastTrumpetCategory: null,
      lastTrumpetClue: null,
      lastTrumpetLocked: false,
      revealedAnswer: null,
      revealQueue: [],
      revealIndex: 0,
      round1Categories: set.round1.categories,
      round2Categories: set.round2.categories,
      round1Values: set.round1.values,
      round2Values: set.round2.values,
      boardReady: true,
      controlReady: true,
    },
    players: {
      ann: { name: 'Ann', teamId: 'team1', connected: true },
      abe: { name: 'Abe', teamId: 'team1', connected: true },
      bob: { name: 'Bob', teamId: 'team2', connected: true },
    },
    teams: {
      team1: makeTeam('Team 1', ['ann', 'abe'], scores.team1),
      team2: makeTeam('Team 2', ['bob'], scores.team2),
    },
    lastTrumpet: {},
    hostOnly: {
      answers: {
        round1: set.round1.clues.map((category) => category.map((clue) => clue.answer)),
        round2: set.round2.clues.map((category) => category.map((clue) => clue.answer)),
        lastTrumpet: set.lastTrumpet.answer,
      },
      clues: {
        round1: set.round1.clues.map((category) => category.map((clue) => clue.text)),
        round2: set.round2.clues.map((category) => category.map((clue) => clue.text)),
        lastTrumpet: set.lastTrumpet.clue,
      },
      lastTrumpetCategory: set.lastTrumpet.category,
      doublePortion: { [`round1:${categoryCount - 1}:4`]: true },
    },
    hostDevices: { board: { deviceId: 'tv', at }, control: { deviceId: 'phone', at } },
    undo: null,
  };
}

/** Every cell of a round marked used, except the one given. */
export function usedCells(round: RoundId, except = '', categoryCount: CategoryCount = 6): Record<string, boolean> {
  const used: Record<string, boolean> = {};
  for (let cat = 0; cat < categoryCount; cat += 1) {
    for (let row = 0; row < 5; row += 1) {
      const key = `${round}:${cat}:${row}`;
      if (key !== except) used[key] = true;
    }
  }
  return used;
}
