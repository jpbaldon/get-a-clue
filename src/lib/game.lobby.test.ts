import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listenerCount, peek, resetFakeRtdb, seed } from '@/test/fake-rtdb';
import { CODE, completeSet, HOST, makeGame } from '@/test/fixtures';

import { STALE_MS } from './constants';
import {
  assignPlayerTeam,
  autoBalanceTeams,
  claimHostDevice,
  createGame,
  endGame,
  hostDevicesReady,
  hostOpenGame,
  joinGame,
  listenPlayerGame,
  proposeAnswer,
  setBuzzOnDelay,
  setBuzzOnReveal,
  setLobbyMode,
  setMaxPlayers,
  setTeamName,
  setTeamsLocked,
  startGame,
  upvoteProposal,
  type PlayerGameView,
} from './game';
import type { GameState } from './types';

const auth = vi.hoisted(() => ({ currentUser: null as { uid: string } | null }));

vi.mock('firebase/database', () => import('@/test/fake-rtdb'));
vi.mock('./firebase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./firebase')>()),
  getRtdb: () => ({}),
  getFirebaseAuth: () => auth,
}));
vi.mock('./sets-api', () => ({ markSetCluesDisplayed: async () => undefined }));

const game = () => peek<GameState>(`games/${CODE}`);
const signInAs = (uid: string) => {
  auth.currentUser = { uid };
};

function startLobby(change: (state: GameState) => void = () => undefined): void {
  const state = makeGame();
  state.meta.phase = 'lobby';
  change(state);
  seed(`games/${CODE}`, state);
}

beforeEach(() => {
  resetFakeRtdb();
  auth.currentUser = null;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('creating a game', () => {
  it('opens a lobby and keeps clues and answers out of the public data', async () => {
    const code = await createGame(HOST, completeSet(), { teamCount: 99, maxPlayers: 1 });
    const created = peek<GameState>(`games/${code}`);

    expect(created.meta).toMatchObject({ hostId: HOST, phase: 'lobby', teamCount: 6, maxPlayers: 2 });
    expect(Object.keys(created.teams)).toHaveLength(6);
    expect(created.hostOnly?.answers.round1[0][0]).toBe('round1 answer 0:0');
    expect(JSON.stringify(created.public)).not.toMatch(/clue \d|answer \d|final/i);
  });

  it('leaves out categories the set does not play', async () => {
    const code = await createGame(HOST, completeSet(5));
    const created = peek<GameState>(`games/${code}`);
    expect(created.public.round1Categories).toHaveLength(5);
    expect(created.public.round2Categories).toHaveLength(5);
    expect(JSON.stringify(created)).not.toMatch(/(clue|answer) 5:/);
  });

  it('rejects an incomplete set', async () => {
    const set = completeSet();
    set.round2.clues[3][3].answer = ' ';
    await expect(createGame(HOST, set)).rejects.toThrow('incomplete');
  });
});

describe('joining', () => {
  it('adds a lobby player without a team, and falls back to a default name', async () => {
    startLobby();
    await joinGame(CODE, 'cat', '  Cat ');
    await joinGame(CODE, 'dan', '  ');
    expect(game().players.cat).toEqual({ name: 'Cat', teamId: '', connected: true });
    expect(game().players.dan.name).toBe('Contestant');
  });

  it('puts a late player on the team in last place', async () => {
    seed(`games/${CODE}`, makeGame({ team1: 200, team2: 600 }));
    await joinGame(CODE, 'cat', 'Cat');
    expect(game().players.cat.teamId).toBe('team1');
    expect(game().teams.team1.memberUids.cat).toBe(true);
  });

  it('breaks a tie for last place by the smaller team, ignoring empty teams', async () => {
    const state = makeGame();
    state.teams.team3 = { name: 'Empty', color: '#fff', score: 0, memberUids: {} };
    seed(`games/${CODE}`, state);
    await joinGame(CODE, 'cat', 'Cat');
    expect(game().players.cat.teamId).toBe('team2');
  });

  it('keeps the name and team of a player who comes back mid-game', async () => {
    const state = makeGame();
    state.players.bob.connected = false;
    seed(`games/${CODE}`, state);
    await joinGame(CODE, 'bob', 'New Name');
    expect(game().players.bob).toEqual({ name: 'Bob', teamId: 'team2', connected: true });
  });

  it('gives each free-for-all player their own team', async () => {
    startLobby((state) => {
      state.meta.mode = 'ffa';
    });
    await joinGame(CODE, 'cat', 'Cat');
    expect(game().players.cat.teamId).toBe('player_cat');
    expect(game().teams.player_cat).toMatchObject({ name: 'Cat', score: 0, memberUids: { cat: true } });
  });

  it('refuses missing, ended and expired rooms', async () => {
    await expect(joinGame(CODE, 'cat', 'Cat')).rejects.toThrow('not found');
    startLobby((state) => {
      state.meta.phase = 'ended';
    });
    await expect(joinGame(CODE, 'cat', 'Cat')).rejects.toThrow('ended');
    startLobby((state) => {
      state.meta.updatedAt = Date.now() - STALE_MS - 1000;
    });
    await expect(joinGame(CODE, 'cat', 'Cat')).rejects.toThrow('expired');
  });

  it('refuses new players when full, but lets an existing player back in', async () => {
    startLobby((state) => {
      state.meta.maxPlayers = 3;
    });
    await expect(joinGame(CODE, 'cat', 'Cat')).rejects.toThrow('full');
    await expect(joinGame(CODE, 'bob', 'Bob')).resolves.toBeUndefined();
  });
});

describe('lobby settings', () => {
  it('auto-balance deals players back and forth across the teams', async () => {
    startLobby((state) => {
      state.players = Object.fromEntries(
        ['a', 'b', 'c', 'd', 'e'].map((uid) => [uid, { name: uid, teamId: '', connected: true }]),
      );
    });
    await autoBalanceTeams(CODE, HOST);
    expect(Object.keys(game().teams.team1.memberUids)).toEqual(['a', 'd', 'e']);
    expect(Object.keys(game().teams.team2.memberUids)).toEqual(['b', 'c']);
    expect(game().players.d.teamId).toBe('team1');
  });

  it('switches between free-for-all and teams', async () => {
    startLobby();
    await setLobbyMode(CODE, HOST, 'ffa');
    expect(game().meta).toMatchObject({ mode: 'ffa', maxPlayers: 6 });
    expect(Object.keys(game().teams).sort()).toEqual(['player_abe', 'player_ann', 'player_bob']);

    await setLobbyMode(CODE, HOST, 'teams', 4);
    expect(Object.keys(game().teams)).toHaveLength(4);
    expect(game().players.ann.teamId).toBe('');
  });

  it('limits the player count for the mode', async () => {
    startLobby();
    await setMaxPlayers(CODE, HOST, 100);
    expect(game().meta.maxPlayers).toBe(36);
    seed(`games/${CODE}/meta/mode`, 'ffa');
    await setMaxPlayers(CODE, HOST, 100);
    expect(game().meta.maxPlayers).toBe(6);
  });

  it('keeps only one of the two automatic buzz settings on', async () => {
    startLobby();
    await setBuzzOnDelay(CODE, HOST, true, 99);
    expect(game().meta).toMatchObject({ buzzOnDelay: true, buzzDelaySeconds: 30, buzzOnReveal: false });
    await setBuzzOnReveal(CODE, HOST, true);
    expect(game().meta).toMatchObject({ buzzOnDelay: false, buzzOnReveal: true });
  });

  it('trims and shortens team names', async () => {
    startLobby();
    await setTeamName(CODE, HOST, 'team1', `  ${'x'.repeat(40)}`);
    expect(game().teams.team1.name).toBe('x'.repeat(32));
    await expect(setTeamName(CODE, HOST, 'team1', '  ')).rejects.toThrow('Enter a team name');
    await expect(setTeamName(CODE, 'ann', 'team1', 'Mine')).rejects.toThrow('Only the host');
  });
});

describe('changing teams', () => {
  it('moves a player and removes them from the old team', async () => {
    startLobby();
    signInAs('abe');
    await assignPlayerTeam(CODE, 'abe', 'team2');
    expect(game().players.abe.teamId).toBe('team2');
    expect(Object.keys(game().teams.team1.memberUids)).toEqual(['ann']);
    expect(game().teams.team2.memberUids.abe).toBe(true);
  });

  it('lets only the host move other players, or anyone once teams are locked', async () => {
    startLobby();
    signInAs('bob');
    await expect(assignPlayerTeam(CODE, 'ann', 'team2')).rejects.toThrow('Only the host');
    await setTeamsLocked(CODE, HOST, true);
    await expect(assignPlayerTeam(CODE, 'bob', 'team1')).rejects.toThrow('locked teams');

    signInAs(HOST);
    await assignPlayerTeam(CODE, 'bob', 'team1');
    expect(game().players.bob.teamId).toBe('team1');
  });
});

describe('starting', () => {
  it('puts Double Portions only in categories that are played', async () => {
    const state = makeGame({}, 5);
    state.meta.phase = 'lobby';
    seed(`games/${CODE}`, state);
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    await startGame(CODE, HOST);
    expect(Object.keys(game().hostOnly?.doublePortion ?? {}).sort()).toEqual([
      'round1:4:4',
      'round2:4:3',
      'round2:4:4',
    ]);
  });

  it('closes the gap left by an empty team', async () => {
    startLobby((state) => {
      state.teams.team3 = { ...state.teams.team2, name: 'Bobcats' };
      state.teams.team2 = { name: 'Team 2', color: '#000', score: 0, memberUids: {} };
      state.players.bob.teamId = 'team3';
    });
    await startGame(CODE, HOST);

    expect(game().meta).toMatchObject({ phase: 'board', teamCount: 2 });
    expect(Object.keys(game().teams)).toEqual(['team1', 'team2']);
    expect(game().teams.team2).toMatchObject({ name: 'Bobcats', memberUids: { bob: true } });
    expect(game().players.bob.teamId).toBe('team2');
    expect(Object.keys(game().players)).toContain(game().public.controlPlayerId);
    expect(Object.keys(game().hostOnly?.doublePortion ?? {})).toHaveLength(3);
  });

  it.each<[string, (state: GameState) => void]>([
    ['two devices', (state) => { state.hostDevices.control = state.hostDevices.board; }],
    ['must be on a team', (state) => { state.players.bob.teamId = ''; }],
    ['two contestant teams', (state) => {
      state.players.bob.teamId = 'team1';
      state.teams.team1.memberUids.bob = true;
      state.teams.team2.memberUids = {};
    }],
  ])('is refused with the message "%s"', async (message, change) => {
    startLobby(change);
    await expect(startGame(CODE, HOST)).rejects.toThrow(message);
    expect(game().meta.phase).toBe('lobby');
  });
});

describe('host devices', () => {
  it('stop counting as ready when a heartbeat is old', () => {
    const at = Date.now();
    const board = { deviceId: 'tv', at };
    expect(hostDevicesReady({ hostDevices: { board, control: { deviceId: 'phone', at } } })).toBe(true);
    expect(hostDevicesReady({ hostDevices: { board, control: { deviceId: 'phone', at: at - 26_000 } } })).toBe(false);
    expect(hostDevicesReady({ hostDevices: { board } })).toBe(false);
    expect(hostDevicesReady(null)).toBe(false);
  });

  it('cannot be the same device for both screens', async () => {
    startLobby((state) => {
      state.hostDevices = {};
    });
    await claimHostDevice(CODE, HOST, 'board', 'tv');
    await expect(claimHostDevice(CODE, HOST, 'control', 'tv')).rejects.toThrow('second device');
    await claimHostDevice(CODE, HOST, 'control', 'phone');
    expect(game().public).toMatchObject({ boardReady: true, controlReady: true });
  });
});

describe('closing a room', () => {
  it('removes an expired room when the host opens it', async () => {
    startLobby((state) => {
      state.meta.updatedAt = Date.now() - STALE_MS - 1000;
    });
    expect(await hostOpenGame(CODE, HOST)).toBe(false);
    expect(game()).toBeNull();
  });

  it('is only for the host, and removes conferral too', async () => {
    startLobby();
    seed(`confer/${CODE}/team1/ann`, { text: 'hi' });
    await expect(endGame(CODE, 'ann')).rejects.toThrow('Only the host');
    await endGame(CODE, HOST);
    expect(game()).toBeNull();
    expect(peek(`confer/${CODE}`)).toBeNull();
  });
});

describe('team conferral', () => {
  it('stores proposals and votes under the team', async () => {
    seed(`games/${CODE}`, makeGame());
    await proposeAnswer(CODE, 'ann', 'Moses');
    await upvoteProposal(CODE, 'abe', 'ann');
    expect(peek(`confer/${CODE}/team1/ann`)).toEqual({ text: 'Moses', voteUids: { abe: true } });
    await expect(upvoteProposal(CODE, 'ann', 'ann')).rejects.toThrow('your own proposal');
  });

  it('pauses only for the team that buzzed', async () => {
    const state = makeGame();
    state.public.buzz = { teamId: 'team1', playerId: 'ann', at: 1 };
    seed(`games/${CODE}`, state);
    await expect(proposeAnswer(CODE, 'abe', 'x')).rejects.toThrow('paused');
    await expect(proposeAnswer(CODE, 'bob', 'x')).resolves.toBeUndefined();
  });
});

describe('the live player view', () => {
  it("follows the player to a new team's conferral and stops when unsubscribed", async () => {
    startLobby();
    seed(`confer/${CODE}/team1/abe`, { text: 'one' });
    seed(`confer/${CODE}/team2/bob`, { text: 'two' });
    const views: PlayerGameView[] = [];
    const stop = listenPlayerGame(CODE, 'ann', (view) => views.push(view));
    expect(views.at(-1)?.myConfer).toEqual({ abe: { text: 'one' } });
    expect(views.at(-1)).not.toHaveProperty('hostOnly');

    signInAs('ann');
    await assignPlayerTeam(CODE, 'ann', 'team2');
    expect(views.at(-1)?.myConfer).toEqual({ bob: { text: 'two' } });

    stop();
    expect(listenerCount()).toBe(0);
  });
});
