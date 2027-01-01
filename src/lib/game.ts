import {
  DataSnapshot,
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';

import {
  BUZZ_HANDICAP_STEP_MS,
  DEFAULT_BUZZ_COOLDOWN_SECONDS,
  DEFAULT_BUZZ_DELAY_SECONDS,
  DEFAULT_BUZZ_HANDICAP_SECONDS,
  DEFAULT_MAX_PLAYERS,
  DEFAULT_TEAM_COUNT,
  DEVICE_ID_STORAGE_KEY,
  DOUBLE_PORTION_ROUND1_COUNT,
  DOUBLE_PORTION_ROUND2_COUNT,
  HOST_DEVICE_STALE_MS,
  MAX_BUZZ_COOLDOWN_SECONDS,
  MAX_BUZZ_DELAY_SECONDS,
  MAX_BUZZ_HANDICAP_SECONDS,
  MAX_PLAYERS_FFA,
  MAX_PLAYERS_TEAMS,
  LAST_TRUMPET_DISPLAYED_KEY,
  MAX_TEAM_NAME_LENGTH,
  MAX_TEAMS,
  MIN_BUZZ_COOLDOWN_SECONDS,
  MIN_BUZZ_DELAY_SECONDS,
  MIN_BUZZ_HANDICAP_SECONDS,
  MIN_PLAYERS,
  MIN_TEAMS,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
  ROUND1_VALUES,
  ROUND2_VALUES,
  ROW_COUNT,
  SLOW_BUZZ_MAX_MS,
  SLOW_BUZZ_MAX_PERCENT,
  SLOW_BUZZ_STEP_MS,
  SLOW_BUZZ_STEP_PERCENT,
  STALE_MS,
  TEAM_COLORS,
  WAGER_FLOOR,
} from './constants';
import { getFirebaseAuth, getRtdb, isPermissionDenied } from './firebase';
import { setComplete, setInPlay } from './question-set';
import { markSetCluesDisplayed } from './sets-api';
import type {
  Buzz,
  GameMeta,
  GameMode,
  GamePublic,
  GameState,
  HostDevices,
  HostOnly,
  LastTrumpetSubmit,
  Phase,
  Player,
  Proposal,
  PublicClue,
  QuestionSet,
  RevealEntry,
  RoundId,
  Team,
  UndoSnapshot,
} from './types';
import { cellKey } from './types';

interface CreateGameOptions {
  maxPlayers?: number;
  mode?: GameMode;
  teamCount?: number;
}

export type HostDeviceRole = 'board' | 'control';

export interface BoardGameView {
  meta: GameMeta | null;
  public: GamePublic | null;
  players: Record<string, Player>;
  teams: Record<string, Team>;
}

export interface PlayerGameView extends BoardGameView {
  myConfer: Record<string, Proposal>;
  myLastTrumpet: LastTrumpetSubmit | null;
}

const gamePath = (code: string, path = '') => `games/${code}${path ? `/${path}` : ''}`;
const conferRoot = (code: string, path = '') => `confer/${code}${path ? `/${path}` : ''}`;

function now(): number {
  return Date.now();
}

/** A placeholder the database replaces with its own clock. Use it for times compared across devices. */
function serverNow(): number {
  return serverTimestamp() as unknown as number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Team scores never drop below 0. */
export function applyScore(score: number, delta: number): number {
  return Math.max(0, score + delta);
}

export function clampBuzzDelaySeconds(value: unknown): number {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed)) return DEFAULT_BUZZ_DELAY_SECONDS;
  return clamp(parsed, MIN_BUZZ_DELAY_SECONDS, MAX_BUZZ_DELAY_SECONDS);
}

export function clampBuzzCooldownSeconds(value: unknown): number {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed)) return DEFAULT_BUZZ_COOLDOWN_SECONDS;
  return clamp(parsed, MIN_BUZZ_COOLDOWN_SECONDS, MAX_BUZZ_COOLDOWN_SECONDS);
}

/** Rounded to tenths of a second. */
export function clampBuzzHandicapSeconds(value: unknown): number {
  const parsed = Math.round(Number(value) * 10) / 10;
  if (!Number.isFinite(parsed)) return DEFAULT_BUZZ_HANDICAP_SECONDS;
  return clamp(parsed, MIN_BUZZ_HANDICAP_SECONDS, MAX_BUZZ_HANDICAP_SECONDS);
}

/**
 * Extra ms each player waits before their buzzer goes live, by uid. Players without a wait are left out.
 * Only whole answers above the average count, so waits go up in full steps.
 * The average is over the team's connected players, so every team keeps someone connected with no wait.
 * A disconnected player gets the same wait as if connected, so dropping out as a clue opens does not avoid it.
 */
export function buzzHandicaps(game: Pick<GameState, 'meta' | 'public' | 'players' | 'teams'>): Record<string, number> {
  const maxMs = clampBuzzHandicapSeconds(game.meta.buzzHandicapMaxSeconds) * 1000;
  if (game.meta.mode === 'ffa' || maxMs === 0) return {};

  const correct = (uid: string) => game.public.correctBuzzes?.[uid] ?? 0;
  return Object.fromEntries(
    Object.values(game.teams ?? {}).flatMap((team) => {
      const uids = Object.keys(team?.memberUids ?? {});
      const aboveAverage = (uid: string) => {
        const group = uids.filter((other) => other === uid || game.players?.[other]?.connected);
        return correct(uid) - group.reduce((sum, other) => sum + correct(other), 0) / group.length;
      };
      return uids
        .map((uid) => [uid, Math.min(maxMs, Math.floor(aboveAverage(uid)) * BUZZ_HANDICAP_STEP_MS)] as const)
        .filter(([, ms]) => ms > 0);
    }),
  );
}

/** How long buzzing had been open on this clue when the current buzz came, in ms. Pauses while someone answers. */
function buzzOpenMs(gamePublic: Pick<GamePublic, 'buzz' | 'buzzOpenedAt' | 'buzzOpenMsBefore'>): number {
  const before = gamePublic.buzzOpenMsBefore ?? 0;
  if (!gamePublic.buzz || !gamePublic.buzzOpenedAt) return before;
  return before + Math.max(0, gamePublic.buzz.at - gamePublic.buzzOpenedAt);
}

/**
 * Points a wrong answer to the current buzz takes away, before the score is cut off at 0.
 * Extra waits for top players do not matter here: everyone's clock starts when buzzing opens.
 */
export function wrongAnswerCost(
  meta: Pick<GameMeta, 'slowBuzzDiscount'>,
  gamePublic: Pick<GamePublic, 'currentClue' | 'buzz' | 'buzzOpenedAt' | 'buzzOpenMsBefore'>,
): number {
  const value = gamePublic.currentClue?.value ?? 0;
  if (!meta.slowBuzzDiscount || !gamePublic.buzz || !gamePublic.buzzOpenedAt) return value;

  const steps = Math.floor(buzzOpenMs(gamePublic) / SLOW_BUZZ_STEP_MS);
  const percent = Math.min(SLOW_BUZZ_MAX_PERCENT, steps * SLOW_BUZZ_STEP_PERCENT);
  return (value * (100 - percent)) / 100;
}

/** Points the answering team would really lose: a score never drops below 0. */
export function wrongAnswerLoss(game: {
  meta: Parameters<typeof wrongAnswerCost>[0];
  public: Parameters<typeof wrongAnswerCost>[1];
  teams: Record<string, Pick<Team, 'score'>>;
}): number {
  const score = game.teams[game.public.buzz?.teamId ?? '']?.score ?? 0;
  return Math.min(wrongAnswerCost(game.meta, game.public), score);
}

export function generateRoomCode(): string {
  return Array.from({ length: ROOM_CODE_LENGTH }, () =>
    ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)],
  ).join('');
}

function defaultTeamName(index: number): string {
  return `Team ${index + 1}`;
}

function makeTeams(count: number, previous: Record<string, Team> = {}): Record<string, Team> {
  return Object.fromEntries(
    Array.from({ length: count }, (_, index) => {
      const id = `team${index + 1}`;
      const color = TEAM_COLORS[index % TEAM_COLORS.length];
      const previousName = previous[id]?.name?.trim();

      return [
        id,
        {
          name: previousName || defaultTeamName(index),
          color: previous[id]?.color || color.hex,
          score: 0,
          memberUids: {},
        },
      ];
    }),
  );
}

function teamSortIndex(teamId: string): number {
  const match = /^team(\d+)$/.exec(teamId);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function teamSize(team: Team | null | undefined): number {
  return Object.keys(team?.memberUids ?? {}).length;
}

export function teamsAreLocked(meta: Pick<GameMeta, 'teamsLocked'> | null | undefined): boolean {
  return meta?.teamsLocked === true;
}

function playerNameKey(name: string): string {
  return name.trim().toLowerCase();
}

export function playerNameTaken(
  players: Record<string, Player> | null | undefined,
  name: string,
  exceptUid = '',
): boolean {
  const needle = playerNameKey(name);
  if (!needle) return false;
  return Object.entries(players ?? {}).some(
    ([uid, player]) => Boolean(player) && uid !== exceptUid && playerNameKey(player.name) === needle,
  );
}

/** RTDB omits null, so an unplaced Double Portion wager arrives as undefined, not null. */
export function isPlacedWager(wager: number | null | undefined): wager is number {
  return typeof wager === 'number' && Number.isFinite(wager);
}

export function formatMoney(amount: number | null | undefined, empty = 'not set'): string {
  return isPlacedWager(amount) ? `$${amount}` : empty;
}

export function clueCategory(
  gamePublic: Pick<GamePublic, 'round1Categories' | 'round2Categories'> | null | undefined,
  clue: Pick<PublicClue, 'round' | 'cat'> | null | undefined,
): string {
  if (!gamePublic || !clue) return '';
  const categories = clue.round === 'round1' ? gamePublic.round1Categories : gamePublic.round2Categories;
  return categories?.[clue.cat] ?? '';
}

export function doublePortionClueHidden(clue: Pick<PublicClue, 'doublePortion' | 'text'> | null | undefined): boolean {
  return Boolean(clue?.doublePortion) && !clue?.text;
}

function occupiedTeams(teams: Record<string, Team> | null | undefined): [string, Team][] {
  return Object.entries(teams ?? {})
    .filter(([, team]) => teamSize(team) > 0)
    .sort(([a], [b]) => teamSortIndex(a) - teamSortIndex(b));
}

/** Pack occupied lobby teams into Team 1..N so a vacant Team 2 does not leave Teams 1 and 3. */
function compactOccupiedTeams(game: GameState): {
  teams: Record<string, Team | null>;
  players: Record<string, Player>;
  teamCount: number;
} {
  const occupied = occupiedTeams(game.teams);
  if (game.meta.mode === 'ffa') {
    return {
      teams: Object.fromEntries(occupied),
      players: game.players ?? {},
      teamCount: occupied.length,
    };
  }

  const idMap: Record<string, string> = {};
  const teams: Record<string, Team | null> = {};
  Object.keys(game.teams ?? {}).forEach((oldId) => {
    teams[oldId] = null;
  });
  occupied.forEach(([oldId, team], index) => {
    const newId = `team${index + 1}`;
    idMap[oldId] = newId;
    teams[newId] = {
      name: team.name?.trim() || defaultTeamName(index),
      color: team.color || TEAM_COLORS[index % TEAM_COLORS.length].hex,
      score: team.score ?? 0,
      memberUids: { ...(team.memberUids ?? {}) },
    };
  });

  const players = Object.fromEntries(
    Object.entries(game.players ?? {}).map(([uid, player]) => [
      uid,
      {
        ...player,
        teamId: player.teamId && idMap[player.teamId] ? idMap[player.teamId] : player.teamId,
      },
    ]),
  );

  return { teams, players, teamCount: occupied.length };
}

/** RTDB drops `{}` and may keep old children; null each key so lockouts/guessed actually clear. */
function clearedFlags(flags: Record<string, boolean> | null | undefined): Record<string, boolean> {
  return Object.fromEntries(Object.keys(flags ?? {}).map((key) => [key, null])) as unknown as Record<string, boolean>;
}

function makeHostOnly(set: QuestionSet, doublePortion: Record<string, boolean> = {}): HostOnly {
  return {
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
    doublePortion,
  };
}

function makePublic(set: QuestionSet): GamePublic {
  return {
    used: {},
    currentClue: null,
    controlPlayerId: '',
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
    round1Categories: [...set.round1.categories],
    round2Categories: [...set.round2.categories],
    round1Values: [...set.round1.values],
    round2Values: [...set.round2.values],
    boardReady: false,
    controlReady: false,
  };
}

type RoundCategories = Pick<GamePublic, 'round1Categories' | 'round2Categories'>;

/** A game keeps the category count its question set had when the room was created. */
export function roundCategoryCount(gamePublic: RoundCategories, round: RoundId): number {
  return (round === 'round1' ? gamePublic.round1Categories : gamePublic.round2Categories).length;
}

function allCellKeys(gamePublic: RoundCategories, round: RoundId): string[] {
  const keys: string[] = [];
  const categoryCount = roundCategoryCount(gamePublic, round);
  for (let cat = 0; cat < categoryCount; cat += 1) {
    for (let row = 0; row < ROW_COUNT; row += 1) {
      keys.push(cellKey(round, cat, row));
    }
  }
  return keys;
}

function pickRandomKeys(keys: string[], count: number): string[] {
  const pool = [...keys];
  const picked: string[] = [];
  while (picked.length < count && pool.length > 0) {
    const index = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(index, 1)[0]);
  }
  return picked;
}

function assignDoublePortions(gamePublic: RoundCategories): Record<string, boolean> {
  return Object.fromEntries(
    [
      ...pickRandomKeys(allCellKeys(gamePublic, 'round1'), DOUBLE_PORTION_ROUND1_COUNT),
      ...pickRandomKeys(allCellKeys(gamePublic, 'round2'), DOUBLE_PORTION_ROUND2_COUNT),
    ].map((key) => [key, true]),
  );
}

function deviceFresh(claim: { deviceId: string; at: number } | undefined): boolean {
  return Boolean(claim?.deviceId && now() - claim.at <= HOST_DEVICE_STALE_MS);
}

export function getHostDeviceId(): string {
  if (typeof window === 'undefined') return '';
  const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (existing) return existing;
  const id = crypto.randomUUID();
  window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
  return id;
}

export function hostDevicesReady(game: Pick<GameState, 'hostDevices'> | null | undefined): boolean {
  const devices = game?.hostDevices ?? {};
  return (
    deviceFresh(devices.board) &&
    deviceFresh(devices.control) &&
    devices.board?.deviceId !== devices.control?.deviceId
  );
}

function snapshotWith(game: GameState, kind: UndoSnapshot['kind']): UndoSnapshot {
  return {
    kind,
    scores: Object.fromEntries(Object.entries(game.teams ?? {}).map(([id, team]) => [id, team.score])),
    lockouts: { ...(game.public.lockouts ?? {}) },
    guessed: { ...(game.public.guessed ?? {}) },
    buzz: game.public.buzz ? { ...game.public.buzz } : null,
    controlPlayerId: game.public.controlPlayerId ?? '',
    used: { ...(game.public.used ?? {}) },
    phase: game.meta.phase,
    currentClue: game.public.currentClue ? { ...game.public.currentClue } : null,
    doublePortionWager: game.public.doublePortionWager ?? null,
    revealedAnswer: game.public.revealedAnswer ?? null,
    buzzOpenedAt: game.public.buzzOpenedAt ?? null,
    buzzOpenMsBefore: game.public.buzzOpenMsBefore ?? null,
    correctBuzzes: { ...(game.public.correctBuzzes ?? {}) },
  };
}

function scoreUpdates(scores: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(scores).map(([teamId, score]) => [`teams/${teamId}/score`, score]),
  );
}

function clearConferUpdates(code: string, teamIds: string[]): Record<string, null> {
  return Object.fromEntries(teamIds.map((teamId) => [conferRoot(code, teamId), null]));
}

async function clearConfer(code: string): Promise<void> {
  await remove(ref(getRtdb(), conferRoot(code)));
}

function activeTeamIds(game: Pick<GameState, 'teams'>): string[] {
  return Object.entries(game.teams ?? {})
    .filter(([, team]) => team && Object.keys(team.memberUids ?? {}).length > 0)
    .map(([teamId]) => teamId);
}

function connectedPlayers(game: Pick<GameState, 'players'>): string[] {
  return Object.entries(game.players ?? {})
    .filter(([, player]) => player.connected)
    .map(([uid]) => uid);
}

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickLateJoinTeamId(teams: Record<string, Team>): string {
  const ids = Object.keys(teams);
  if (ids.length === 0) throw new Error('No teams available.');

  const minScore = Math.min(...ids.map((id) => teams[id].score ?? 0));
  const lastPlace = ids.filter((id) => (teams[id].score ?? 0) === minScore);
  if (lastPlace.length === 1) return lastPlace[0];

  const minSize = Math.min(...lastPlace.map((id) => teamSize(teams[id])));
  const fewest = lastPlace.filter((id) => teamSize(teams[id]) === minSize);
  if (fewest.length === 1) return fewest[0];
  return randomItem(fewest);
}

function pickRoundOneControl(game: GameState): string {
  const connected = connectedPlayers(game);
  return connected.length ? randomItem(connected) : Object.keys(game.players ?? {})[0] ?? '';
}

function pickRoundTwoControl(game: GameState): string {
  const teams = activeTeamIds(game)
    .map((teamId) => game.teams[teamId])
    .filter(Boolean);
  const lowScore = Math.min(...teams.map((team) => team.score));
  const candidates = teams
    .filter((team) => team.score === lowScore)
    .flatMap((team) => Object.keys(team.memberUids ?? {}))
    .filter((uid) => game.players[uid]?.connected);

  return candidates.length ? randomItem(candidates) : pickRoundOneControl(game);
}

function getRoundValues(round: RoundId): readonly number[] {
  return round === 'round1' ? ROUND1_VALUES : ROUND2_VALUES;
}

function allCellsUsed(game: GameState, round: RoundId): boolean {
  return allCellKeys(game.public, round).every((key) => game.public.used?.[key]);
}

function getHighestFaceValue(round: RoundId): number {
  return Math.max(...getRoundValues(round));
}

/** A team may always wager up to the round's highest value, even with a lower score. */
export function maxDoublePortionWager(score: number, round: RoundId): number {
  return Math.max(score, getHighestFaceValue(round));
}

function currentClue(game: GameState): PublicClue {
  if (!game.public.currentClue) throw new Error('No clue is currently active.');
  return game.public.currentClue;
}

function currentAnswer(game: GameState, clue: PublicClue): string {
  return game.hostOnly?.answers?.[clue.round]?.[clue.cat]?.[clue.row] ?? '';
}

export function canStartLastTrumpet(phase: Phase | undefined): boolean {
  return (
    phase === 'board' ||
    phase === 'clue' ||
    phase === 'buzzOpen' ||
    phase === 'answering' ||
    phase === 'doublePortion' ||
    phase === 'answerRevealed'
  );
}

export function isLastTrumpetPhase(phase: Phase | undefined): boolean {
  return phase === 'lastTrumpetWager' || phase === 'lastTrumpetAnswer' || phase === 'lastTrumpetReveal';
}

function emptyLastTrumpetSubmit(): LastTrumpetSubmit {
  return { wager: 0, answer: '', wagerBy: '', answerBy: '' };
}

/** The room's copy, which matches its stored answer. The saved set may have been edited since the room was created. */
export function lastTrumpetClueText(game: GameState, fallback = ''): string {
  return game.hostOnly?.clues?.lastTrumpet || fallback;
}

/** The room's copy, for the same reason as `lastTrumpetClueText`. */
export function lastTrumpetCategoryText(game: GameState, fallback = ''): string {
  return game.hostOnly?.lastTrumpetCategory || game.public.lastTrumpetCategory || fallback;
}

function recordDisplayed(setId: string | undefined, keys: string[]): void {
  if (!setId) return;
  void markSetCluesDisplayed(setId, keys).catch(() => undefined);
}

function assertHost(game: GameState, uid: string): void {
  if (game.meta.hostId !== uid) throw new Error('Only the host can do that.');
}

function getPlayerTeam(game: GameState, uid: string): string {
  const teamId = game.players?.[uid]?.teamId;
  if (!teamId) throw new Error('Player is not on a team.');
  return teamId;
}

async function readGameChild<T>(code: string, path: string): Promise<T | null> {
  const snapshot = await get(ref(getRtdb(), gamePath(code, path)));
  return snapshot.exists() ? (snapshot.val() as T) : null;
}

async function readPlayer(code: string, uid: string): Promise<Player> {
  const player = await readGameChild<Player>(code, `players/${uid}`);
  if (!player) throw new Error('Player not found.');
  return player;
}

async function readPlayerTeamId(code: string, uid: string): Promise<string> {
  const player = await readPlayer(code, uid);
  if (!player.teamId) throw new Error('Player is not on a team.');
  return player.teamId;
}

async function assertConferralOpen(code: string, teamId: string): Promise<void> {
  const gamePublic = await readGameChild<GamePublic>(code, 'public');
  if (gamePublic?.buzz?.teamId === teamId) {
    throw new Error('Conferral is paused while your teammate answers.');
  }
}

async function readGame(code: string): Promise<GameState | null> {
  const snapshot = await get(ref(getRtdb(), gamePath(code)));
  return snapshot.exists() ? (snapshot.val() as GameState) : null;
}

export function listenHostGame(code: string, callback: (game: GameState | null) => void): () => void {
  return onValue(ref(getRtdb(), gamePath(code)), (snapshot) => {
    callback(snapshot.exists() ? (snapshot.val() as GameState) : null);
  });
}

export function listenPlayerGame(
  code: string,
  uid: string,
  callback: (game: PlayerGameView) => void,
): () => void {
  const state: PlayerGameView = {
    meta: null,
    public: null,
    players: {},
    teams: {},
    myConfer: {},
    myLastTrumpet: null,
  };
  let conferUnsubscribe: (() => void) | null = null;
  let lastTrumpetUnsubscribe: (() => void) | null = null;
  let currentTeamId = '';

  const emit = () => callback({ ...state });
  const resetTeamListeners = (teamId: string) => {
    if (teamId === currentTeamId) return;
    conferUnsubscribe?.();
    lastTrumpetUnsubscribe?.();
    currentTeamId = teamId;
    state.myConfer = {};
    state.myLastTrumpet = null;

    if (!teamId) {
      emit();
      return;
    }

    conferUnsubscribe = onValue(
      ref(getRtdb(), conferRoot(code, teamId)),
      (snapshot) => {
        state.myConfer = snapshot.val() ?? {};
        emit();
      },
      () => {
        conferUnsubscribe = null;
        currentTeamId = '';
      },
    );
    lastTrumpetUnsubscribe = onValue(
      ref(getRtdb(), gamePath(code, `lastTrumpet/${teamId}`)),
      (snapshot) => {
        state.myLastTrumpet = snapshot.val() ?? null;
        emit();
      },
    );
  };

  const unsubscribes = [
    onValue(ref(getRtdb(), gamePath(code, 'meta')), (snapshot) => {
      state.meta = snapshot.val() ?? null;
      emit();
    }),
    onValue(ref(getRtdb(), gamePath(code, 'public')), (snapshot) => {
      state.public = snapshot.val() ?? null;
      emit();
    }),
    onValue(ref(getRtdb(), gamePath(code, 'players')), (snapshot) => {
      state.players = snapshot.val() ?? {};
      resetTeamListeners(state.players[uid]?.teamId ?? '');
      emit();
    }),
    onValue(ref(getRtdb(), gamePath(code, 'teams')), (snapshot) => {
      state.teams = snapshot.val() ?? {};
      resetTeamListeners(state.players[uid]?.teamId ?? '');
      emit();
    }),
  ];

  return () => {
    unsubscribes.forEach((unsubscribe) => unsubscribe());
    conferUnsubscribe?.();
    lastTrumpetUnsubscribe?.();
  };
}

export function listenBoardGame(
  code: string,
  callback: (game: BoardGameView) => void,
): () => void {
  const state: BoardGameView = {
    meta: null,
    public: null,
    players: {},
    teams: {},
  };
  const emit = () => callback({ ...state });
  const unsubscribes = [
    onValue(ref(getRtdb(), gamePath(code, 'meta')), (snapshot) => {
      state.meta = snapshot.val() ?? null;
      emit();
    }),
    onValue(ref(getRtdb(), gamePath(code, 'public')), (snapshot) => {
      state.public = snapshot.val() ?? null;
      emit();
    }),
    onValue(ref(getRtdb(), gamePath(code, 'players')), (snapshot) => {
      state.players = snapshot.val() ?? {};
      emit();
    }),
    onValue(ref(getRtdb(), gamePath(code, 'teams')), (snapshot) => {
      state.teams = snapshot.val() ?? {};
      emit();
    }),
  ];
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
}

export async function hostOpenGame(code: string, uid: string): Promise<boolean> {
  const meta = await readGameChild<GameMeta>(code, 'meta');
  if (!meta) return false;
  if (now() - (meta.updatedAt ?? 0) > STALE_MS) {
    await clearConfer(code);
    await remove(ref(getRtdb(), gamePath(code)));
    return false;
  }
  if (meta.hostId !== uid) throw new Error('Only the host can do that.');
  await update(ref(getRtdb(), gamePath(code, 'meta')), { updatedAt: now() });
  return true;
}

export async function claimHostDevice(
  code: string,
  hostId: string,
  role: HostDeviceRole,
  deviceId: string,
): Promise<void> {
  if (!deviceId) throw new Error('This browser could not store a device id.');
  const [meta, devices] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readGameChild<HostDevices>(code, 'hostDevices'),
  ]);
  if (!meta) throw new Error('Room not found.');
  if (meta.hostId !== hostId) throw new Error('Only the host can do that.');

  const next: HostDevices = { ...(devices ?? {}) };
  const otherRole: HostDeviceRole = role === 'board' ? 'control' : 'board';
  const other = next[otherRole];
  if (other?.deviceId === deviceId && deviceFresh(other)) {
    throw new Error('Use a second device for the other host screen. Two tabs in the same browser are the same device.');
  }

  next[role] = { deviceId, at: now() };
  await update(ref(getRtdb(), gamePath(code)), {
    [`hostDevices/${role}`]: next[role],
    'public/boardReady': deviceFresh(next.board),
    'public/controlReady': deviceFresh(next.control),
    'meta/updatedAt': now(),
  });
}

export async function createGame(hostId: string, setData: QuestionSet, options: CreateGameOptions = {}): Promise<string> {
  if (!setComplete(setData)) {
    throw new Error('This set is incomplete. Fill every clue and answer first.');
  }

  const playedSet = setInPlay(setData);
  const mode = options.mode ?? 'teams';
  const maxPlayers = clamp(options.maxPlayers ?? DEFAULT_MAX_PLAYERS, MIN_PLAYERS, MAX_PLAYERS_TEAMS);
  const teamCount =
    mode === 'ffa' ? 0 : clamp(options.teamCount ?? DEFAULT_TEAM_COUNT, MIN_TEAMS, MAX_TEAMS);

  for (let attempt = 0; attempt < 10; attempt += 1) {
      const code = generateRoomCode();
    const existing = await get(ref(getRtdb(), gamePath(code, 'meta')));
    if (existing.exists()) continue;

    const createdAt = now();
    const meta: GameMeta = {
      hostId,
      setId: setData.id,
      setTitle: setData.title,
      phase: 'lobby',
      round: 'round1',
      roomCode: code,
      maxPlayers,
      mode,
      teamCount,
      buzzOnReveal: false,
      buzzOnDelay: false,
      buzzDelaySeconds: DEFAULT_BUZZ_DELAY_SECONDS,
      buzzCooldownSeconds: DEFAULT_BUZZ_COOLDOWN_SECONDS,
      buzzHandicapMaxSeconds: DEFAULT_BUZZ_HANDICAP_SECONDS,
      slowBuzzDiscount: true,
      teamsLocked: false,
      updatedAt: createdAt,
      createdAt,
    };

    await set(ref(getRtdb(), gamePath(code)), {
      meta,
      public: makePublic(playedSet),
      players: {},
      teams: mode === 'ffa' ? {} : makeTeams(teamCount),
      lastTrumpet: {},
      hostOnly: makeHostOnly(playedSet),
      hostDevices: {},
      undo: null,
    });

    return code;
  }

  throw new Error('Could not create a unique room code. Try again.');
}

export async function joinGame(code: string, uid: string, name: string): Promise<void> {
  const [meta, players, teams] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readGameChild<Record<string, Player>>(code, 'players'),
    readGameChild<Record<string, Team>>(code, 'teams'),
  ]);
  if (!meta) throw new Error('Room not found.');
  if (now() - (meta.updatedAt ?? 0) > STALE_MS) throw new Error('This room has expired.');
  if (meta.phase === 'ended') throw new Error('This game has ended.');

  const currentPlayers = players ?? {};
  const currentTeams = teams ?? {};
  const alreadyJoined = Boolean(currentPlayers[uid]);
  const cap = meta.mode === 'ffa'
    ? Math.min(meta.maxPlayers, MAX_PLAYERS_FFA)
    : meta.maxPlayers;
  if (!alreadyJoined && Object.keys(currentPlayers).length >= cap) {
    throw new Error('This room is full.');
  }

  const playerName = name.trim() || 'Contestant';
  const nameIsChanging = !alreadyJoined || meta.phase === 'lobby';
  if (nameIsChanging && playerNameTaken(currentPlayers, playerName, uid)) {
    throw new Error('That name is already in this room.');
  }

  if (alreadyJoined) {
    const existing = currentPlayers[uid];
    if (meta.phase === 'lobby') {
      let teamId = existing.teamId ?? '';
      if (meta.mode === 'ffa') {
        teamId = `player_${uid}`;
        if (!currentTeams[teamId]) {
          await set(ref(getRtdb(), gamePath(code, `teams/${teamId}`)), {
            name: playerName,
            color: TEAM_COLORS[Object.keys(currentTeams).length % TEAM_COLORS.length].hex,
            score: 0,
            memberUids: { [uid]: true },
          });
        }
      }
      await set(ref(getRtdb(), gamePath(code, `players/${uid}`)), {
        name: playerName,
        teamId,
        connected: true,
      });
      await setPlayerConnected(code, uid, true);
      return;
    }

    await setPlayerConnected(code, uid, true);
    return;
  }

  if (meta.phase === 'lobby') {
    let teamId = '';
    if (meta.mode === 'ffa') {
      teamId = `player_${uid}`;
      await set(ref(getRtdb(), gamePath(code, `teams/${teamId}`)), {
        name: playerName,
        color: TEAM_COLORS[Object.keys(currentTeams).length % TEAM_COLORS.length].hex,
        score: 0,
        memberUids: { [uid]: true },
      });
    } else if (teamsAreLocked(meta)) {
      teamId = pickLateJoinTeamId(currentTeams);
    }
    await set(ref(getRtdb(), gamePath(code, `players/${uid}`)), {
      name: playerName,
      teamId,
      connected: true,
    });
    if (teamId && meta.mode !== 'ffa') {
      await set(ref(getRtdb(), gamePath(code, `teams/${teamId}/memberUids/${uid}`)), true);
    }
    await setPlayerConnected(code, uid, true);
    return;
  }

  if (meta.mode === 'ffa') {
    const teamId = `player_${uid}`;
    await set(ref(getRtdb(), gamePath(code, `teams/${teamId}`)), {
      name: playerName,
      color: TEAM_COLORS[Object.keys(currentTeams).length % TEAM_COLORS.length].hex,
      score: 0,
      memberUids: { [uid]: true },
    });
    await set(ref(getRtdb(), gamePath(code, `players/${uid}`)), {
      name: playerName,
      teamId,
      connected: true,
    });
    await setPlayerConnected(code, uid, true);
    return;
  }

  const occupied = Object.fromEntries(
    Object.entries(currentTeams).filter(([, team]) => teamSize(team) > 0),
  );
  const pool = Object.keys(occupied).length > 0 ? occupied : currentTeams;
  const teamId = pickLateJoinTeamId(pool);
  await set(ref(getRtdb(), gamePath(code, `players/${uid}`)), {
    name: playerName,
    teamId,
    connected: true,
  });
  await set(ref(getRtdb(), gamePath(code, `teams/${teamId}/memberUids/${uid}`)), true);
  await setPlayerConnected(code, uid, true);
}

export async function setPlayerConnected(code: string, uid: string, connected: boolean): Promise<void> {
  const connectedRef = ref(getRtdb(), gamePath(code, `players/${uid}/connected`));
  if (connected) {
    await set(connectedRef, true);
    try {
      await onDisconnect(connectedRef).set(false);
    } catch {
      // Join still succeeds if this browser cannot register a disconnect hook.
    }
    return;
  }
  try {
    await onDisconnect(connectedRef).cancel();
  } catch {
    // The player may never have registered onDisconnect.
  }
  await set(connectedRef, false);
}

export async function setLobbyMode(
  code: string,
  hostId: string,
  mode: GameMode,
  teamCount = DEFAULT_TEAM_COUNT,
): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'lobby') throw new Error('Teams freeze after the game starts.');
    const players = game.players ?? {};
    if (mode === 'ffa' && Object.keys(players).length > MAX_PLAYERS_FFA) {
      throw new Error('Free-for-all is only available with six or fewer players.');
    }

    const nextTeamCount = mode === 'ffa' ? Object.keys(players).length : clamp(teamCount, MIN_TEAMS, MAX_TEAMS);
    const teams = mode === 'ffa'
      ? Object.fromEntries(
          Object.entries(players).map(([uid, player], index) => [
            `player_${uid}`,
            {
              name: player.name,
              color: TEAM_COLORS[index % TEAM_COLORS.length].hex,
              score: 0,
              memberUids: { [uid]: true },
            },
          ]),
        )
      : makeTeams(nextTeamCount, game.teams ?? {});

    Object.entries(players).forEach(([uid, player]) => {
      player.teamId = mode === 'ffa' ? `player_${uid}` : '';
    });

    return {
      ...game,
      meta: {
        ...game.meta,
        mode,
        teamCount: nextTeamCount,
        maxPlayers: mode === 'ffa' ? Math.min(game.meta.maxPlayers, MAX_PLAYERS_FFA) : game.meta.maxPlayers,
        teamsLocked: false,
        updatedAt: now(),
      },
      players,
      teams,
    };
  });
}

export async function setMaxPlayers(code: string, hostId: string, maxPlayers: number): Promise<void> {
  const game = await readGame(code);
  if (!game) throw new Error('Room not found.');
  assertHost(game, hostId);
  const cap = game.meta.mode === 'ffa' ? MAX_PLAYERS_FFA : MAX_PLAYERS_TEAMS;
  await update(ref(getRtdb(), gamePath(code, 'meta')), {
    maxPlayers: clamp(maxPlayers, MIN_PLAYERS, cap),
    updatedAt: now(),
  });
}

export async function setBuzzOnReveal(code: string, hostId: string, enabled: boolean): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    game.meta.buzzOnReveal = enabled;
    if (enabled) game.meta.buzzOnDelay = false;
    game.meta.updatedAt = now();
    if (enabled && game.meta.phase === 'clue') {
      game.meta.phase = 'buzzOpen';
      game.public.buzz = null;
      game.public.buzzOpensAt = null;
      game.public.buzzOpenedAt = serverNow();
    }
    return game;
  });
}

export async function setBuzzOnDelay(code: string, hostId: string, enabled: boolean, seconds?: number): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    game.meta.buzzOnDelay = enabled;
    game.meta.buzzDelaySeconds = clampBuzzDelaySeconds(seconds ?? game.meta.buzzDelaySeconds);
    if (enabled) game.meta.buzzOnReveal = false;
    game.meta.updatedAt = now();
    return game;
  });
}

export async function setBuzzCooldownSeconds(code: string, hostId: string, seconds: number): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    game.meta.buzzCooldownSeconds = clampBuzzCooldownSeconds(seconds);
    game.meta.updatedAt = now();
    return game;
  });
}

/** Applies from the next clue: waits for an open clue are already set. */
export async function setBuzzHandicapMaxSeconds(code: string, hostId: string, seconds: number): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    game.meta.buzzHandicapMaxSeconds = clampBuzzHandicapSeconds(seconds);
    game.meta.updatedAt = now();
    return game;
  });
}

export async function setSlowBuzzDiscount(code: string, hostId: string, enabled: boolean): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    game.meta.slowBuzzDiscount = enabled;
    game.meta.updatedAt = now();
    return game;
  });
}

export async function setTeamsLocked(code: string, hostId: string, locked: boolean): Promise<void> {
  const game = await readGame(code);
  if (!game) throw new Error('Room not found.');
  assertHost(game, hostId);
  if (game.meta.phase !== 'lobby') throw new Error('Teams freeze after the game starts.');
  if (locked && game.meta.mode === 'ffa') {
    throw new Error('Team lock is only available in team games.');
  }
  await update(ref(getRtdb(), gamePath(code, 'meta')), {
    teamsLocked: locked,
    updatedAt: now(),
  });
}

export async function setTeamName(code: string, hostId: string, teamId: string, name: string): Promise<void> {
  const game = await readGame(code);
  if (!game) throw new Error('Room not found.');
  assertHost(game, hostId);
  if (game.meta.phase !== 'lobby') throw new Error('Team names freeze after the game starts.');
  if (game.meta.mode === 'ffa') throw new Error('Team names are only available in team games.');
  if (!game.teams?.[teamId]) throw new Error('That team does not exist.');

  const nextName = name.trim().slice(0, MAX_TEAM_NAME_LENGTH);
  if (!nextName) throw new Error('Enter a team name.');

  await update(ref(getRtdb(), gamePath(code)), {
    [`teams/${teamId}/name`]: nextName,
    'meta/updatedAt': now(),
  });
}

export async function assignPlayerTeam(code: string, uid: string, teamId: string): Promise<void> {
  const [meta, player, teams] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readGameChild<Player>(code, `players/${uid}`),
    readGameChild<Record<string, Team>>(code, 'teams'),
  ]);
  if (!meta) throw new Error('Room not found.');
  if (meta.phase !== 'lobby') throw new Error('Teams freeze after the game starts.');
  if (meta.mode === 'ffa') throw new Error('Team selection is disabled in free-for-all.');
  if (!player || !teams?.[teamId]) throw new Error('Invalid team assignment.');

  const actorId = getFirebaseAuth().currentUser?.uid;
  if (!actorId) throw new Error('Sign in first.');
  if (actorId !== meta.hostId && actorId !== uid) {
    throw new Error('Only the host can move other players.');
  }
  if (teamsAreLocked(meta) && actorId !== meta.hostId) {
    throw new Error('The host has locked teams.');
  }

  await set(ref(getRtdb(), gamePath(code, `teams/${teamId}/memberUids/${uid}`)), true);
  await update(ref(getRtdb(), gamePath(code, `players/${uid}`)), { teamId });
  if (player.teamId && player.teamId !== teamId) {
    await set(ref(getRtdb(), gamePath(code, `teams/${player.teamId}/memberUids/${uid}`)), null);
  }
}

export async function setPlayerName(code: string, uid: string, name: string): Promise<void> {
  const [meta, player] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readGameChild<Player>(code, `players/${uid}`),
  ]);
  if (!meta) throw new Error('Room not found.');
  if (!player) throw new Error('Player not found.');
  if (meta.phase !== 'lobby') throw new Error('Names freeze after the game starts.');
  const nextName = name.trim();
  if (!nextName) throw new Error('Enter a name.');
  const players = await readGameChild<Record<string, Player>>(code, 'players');
  if (playerNameTaken(players, nextName, uid)) {
    throw new Error('That name is already in this room.');
  }
  await update(ref(getRtdb(), gamePath(code, `players/${uid}`)), { name: nextName });
}

export async function kickGhost(code: string, hostId: string, uid: string): Promise<void> {
  const game = await readGame(code);
  if (!game) throw new Error('Room not found.');
  assertHost(game, hostId);
  const player = game.players?.[uid];
  if (!player) throw new Error('Player not found.');
  if (player.connected && game.meta.phase !== 'lobby') {
    throw new Error('That contestant is still in the room.');
  }

  const teamId = player.teamId ?? '';
  const remainingPlayers = { ...(game.players ?? {}) };
  delete remainingPlayers[uid];

  const updates: Record<string, unknown> = {
    [`players/${uid}`]: null,
    [`public/correctBuzzes/${uid}`]: null,
    [`public/buzzHandicaps/${uid}`]: null,
    'meta/updatedAt': now(),
  };

  if (teamId && game.teams?.[teamId]) {
    const remainingMembers = Object.keys(game.teams[teamId].memberUids ?? {}).filter((id) => id !== uid);
    if (game.meta.mode === 'ffa' && remainingMembers.length === 0) {
      updates[`teams/${teamId}`] = null;
    } else {
      updates[`teams/${teamId}/memberUids/${uid}`] = null;
    }
  }

  if (game.public?.controlPlayerId === uid) {
    const teammates = Object.entries(remainingPlayers)
      .filter(([, other]) => other?.connected && other.teamId === teamId)
      .map(([id]) => id);
    updates['public/controlPlayerId'] = teammates.length
      ? randomItem(teammates)
      : pickRoundOneControl({ ...game, players: remainingPlayers });
  }

  if (game.public?.buzz?.playerId === uid) {
    updates['public/buzz'] = null;
    updates['public/buzzOpenedAt'] = serverNow();
    updates['public/buzzOpenMsBefore'] = buzzOpenMs(game.public);
    if (game.meta.phase === 'answering') updates['meta/phase'] = 'buzzOpen';
  }

  await update(ref(getRtdb(), gamePath(code)), updates);
}

export async function autoBalanceTeams(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'lobby') throw new Error('Teams freeze after the game starts.');
    if (game.meta.mode === 'ffa') return game;

    const teamIds = Object.keys(game.teams ?? {});
    teamIds.forEach((teamId) => {
      game.teams[teamId].memberUids = {};
    });

    Object.keys(game.players ?? {}).forEach((uid, index) => {
      const cycle = Math.floor(index / teamIds.length);
      const offset = index % teamIds.length;
      const teamId = teamIds[cycle % 2 === 0 ? offset : teamIds.length - 1 - offset];
      game.players[uid].teamId = teamId;
      game.teams[teamId].memberUids[uid] = true;
    });
    game.meta.updatedAt = now();

    return game;
  });
}

export async function startGame(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'lobby') throw new Error('Game has already started.');

    if (!hostDevicesReady(game)) {
      throw new Error('Sign in on two devices first: one for the Discord board, one for host controls.');
    }

    const playerEntries = Object.entries(game.players ?? {});
    if (playerEntries.length < MIN_PLAYERS) throw new Error('At least two contestants are required.');
    if (playerEntries.some(([, player]) => !player.teamId)) throw new Error('Every player must be on a team.');

    const { teams, players, teamCount } = compactOccupiedTeams(game);
    if (teamCount < MIN_TEAMS) throw new Error('At least two contestant teams are required.');

    const nextGame = { ...game, teams, players } as GameState;
    const controlPlayerId = pickRoundOneControl(nextGame);
    const doublePortion = assignDoublePortions(game.public);

    return {
      ...nextGame,
      meta: {
        ...game.meta,
        phase: 'board' as Phase,
        teamCount,
        updatedAt: now(),
      },
      public: {
        ...game.public,
        controlPlayerId,
      },
      hostOnly: {
        answers: game.hostOnly?.answers ?? { round1: [], round2: [], lastTrumpet: '' },
        clues: game.hostOnly?.clues ?? { round1: [], round2: [], lastTrumpet: '' },
        lastTrumpetCategory: game.hostOnly?.lastTrumpetCategory ?? '',
        doublePortion,
      },
    };
  });
}

export async function openCell(
  code: string,
  hostId: string,
  round: RoundId,
  cat: number,
  row: number,
  setData?: QuestionSet,
): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.public.used?.[cellKey(round, cat, row)]) throw new Error('That cell has already been used.');
    if (game.meta.phase !== 'board') throw new Error('A clue is already active.');
    const text =
      game.hostOnly?.clues?.[round]?.[cat]?.[row] ?? setData?.[round].clues[cat]?.[row]?.text;
    if (typeof text !== 'string') throw new Error('Invalid clue.');
    const values = round === 'round1' ? game.public.round1Values : game.public.round2Values;
    const value = values[row];
    const isDoublePortion = Boolean(game.hostOnly?.doublePortion?.[cellKey(round, cat, row)]);
    const publicClue: PublicClue = {
      round,
      cat,
      row,
      text: isDoublePortion ? '' : text,
      value,
      doublePortion: isDoublePortion,
    };

    let phase: Phase = 'clue';
    let buzzOpensAt: number | null = null;
    if (isDoublePortion) {
      phase = 'doublePortion';
    } else if (game.meta.buzzOnReveal) {
      phase = 'buzzOpen';
    } else if (game.meta.buzzOnDelay) {
      buzzOpensAt = now() + clampBuzzDelaySeconds(game.meta.buzzDelaySeconds) * 1000;
    }

    return {
      ...game,
      meta: {
        ...game.meta,
        phase,
        round,
        updatedAt: now(),
      },
      public: {
        ...game.public,
        currentClue: publicClue,
        buzz: null,
        buzzOpensAt,
        buzzOpenedAt: phase === 'buzzOpen' ? serverNow() : null,
        buzzOpenMsBefore: null,
        buzzHandicaps: buzzHandicaps(game),
        lockouts: clearedFlags(game.public.lockouts),
        guessed: clearedFlags(game.public.guessed),
        doublePortionWager: null,
        revealedAnswer: null,
      },
      undo: null,
    };
  });
  const meta = await readGameChild<GameMeta>(code, 'meta');
  recordDisplayed(meta?.setId, [cellKey(round, cat, row)]);
  await clearConfer(code);
}

export async function openBuzzing(code: string, hostId: string): Promise<void> {
  const game = await readGame(code);
  if (!game) throw new Error('Room not found.');
  assertHost(game, hostId);
  if (game.meta.phase !== 'clue' && game.meta.phase !== 'answering') return;
  if (game.meta.phase === 'answering' && game.public.buzz) return;
  await update(ref(getRtdb(), gamePath(code)), {
    'meta/phase': 'buzzOpen',
    'meta/updatedAt': now(),
    'public/buzz': null,
    'public/buzzOpensAt': null,
    'public/buzzOpenedAt': serverNow(),
  });
}

export async function buzz(code: string, uid: string): Promise<void> {
  const [meta, gamePublic, player] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readGameChild<GamePublic>(code, 'public'),
    readGameChild<Player>(code, `players/${uid}`),
  ]);
  if (!meta || !gamePublic) throw new Error('Room not found.');
  if (!player?.teamId) throw new Error('Player is not on a team.');
  if (meta.phase !== 'buzzOpen') throw new Error('Buzzing is not open.');
  if (gamePublic.lockouts?.[player.teamId] === true) throw new Error('Your team is locked out for this clue.');

  await runTransaction(ref(getRtdb(), gamePath(code, 'public/buzz')), (current: Buzz | null) => {
    if (current) return current;
    return { teamId: player.teamId, playerId: uid, at: serverNow() };
  });
}

export async function acknowledgeBuzz(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'buzzOpen' || !game.public.buzz) return game;
    game.meta.phase = 'answering';
    game.meta.updatedAt = now();
    return game;
  });
}

/** Judges `expected`, the buzz the host was looking at. Does nothing if that buzz is no longer the current one. */
export async function judgeBuzz(code: string, hostId: string, correct: boolean, expected?: Buzz): Promise<void> {
  let judged = false;
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    judged = false;
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    const buzzValue = game.public.buzz;
    if (expected && (buzzValue?.playerId !== expected.playerId || buzzValue.at !== expected.at)) return game;
    const clue = currentClue(game);
    if (!buzzValue) throw new Error('No team has buzzed.');
    const team = game.teams[buzzValue.teamId];
    const undo = snapshotWith(game, correct ? 'correct' : 'incorrect');
    const score = applyScore(team.score, correct ? clue.value : -wrongAnswerCost(game.meta, game.public));
    const openMs = buzzOpenMs(game.public);

    game.teams[buzzValue.teamId] = { ...team, score };
    game.public.guessed = { ...(game.public.guessed ?? {}), [buzzValue.teamId]: true };
    game.public.lockouts = correct
      ? clearedFlags(game.public.lockouts)
      : { ...(game.public.lockouts ?? {}), [buzzValue.teamId]: true };
    game.public.buzz = null;
    game.public.buzzOpensAt = null;

    if (correct) {
      game.public.used = { ...(game.public.used ?? {}), [cellKey(clue.round, clue.cat, clue.row)]: true };
      game.public.controlPlayerId = buzzValue.playerId;
      game.public.correctBuzzes = {
        ...(game.public.correctBuzzes ?? {}),
        [buzzValue.playerId]: (game.public.correctBuzzes?.[buzzValue.playerId] ?? 0) + 1,
      };
      game.public.currentClue = null;
      game.meta.phase = nextBoardPhase(game);
    } else {
      game.public.deductions = {
        ...(game.public.deductions ?? {}),
        [buzzValue.teamId]: Math.max(0, team.score - score),
      };
      game.public.buzzOpenedAt = serverNow();
      game.public.buzzOpenMsBefore = openMs;
      game.meta.phase = 'buzzOpen';
    }

    game.undo = undo;
    game.meta.updatedAt = now();
    judged = true;
    return game;
  });
  if (correct && judged) await clearConfer(code);
}

function nextBoardPhase(game: GameState): Phase {
  if (allCellsUsed(game, 'round1') && game.meta.round === 'round1') {
    game.meta.round = 'round2';
    game.public.controlPlayerId = pickRoundTwoControl(game);
    return 'board';
  }
  return 'board';
}

export async function revealSkip(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    const clue = currentClue(game);
    if (game.meta.phase === 'answerRevealed') return game;
    game.undo = snapshotWith(game, 'revealSkip');
    if (clue.doublePortion && !clue.text) {
      const hiddenText = game.hostOnly?.clues?.[clue.round]?.[clue.cat]?.[clue.row] ?? '';
      if (hiddenText) game.public.currentClue = { ...clue, text: hiddenText };
    }
    game.public.used = { ...(game.public.used ?? {}), [cellKey(clue.round, clue.cat, clue.row)]: true };
    game.public.revealedAnswer = currentAnswer(game, clue);
    game.public.buzz = null;
    game.public.buzzOpensAt = null;
    game.public.lockouts = clearedFlags(game.public.lockouts);
    game.public.guessed = clearedFlags(game.public.guessed);
    game.public.doublePortionWager = null;
    game.meta.phase = 'answerRevealed';
    game.meta.updatedAt = now();
    return game;
  });
  await clearConfer(code);
}

export async function dismissRevealedClue(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'answerRevealed') return game;
    game.public.currentClue = null;
    game.public.revealedAnswer = null;
    game.public.buzz = null;
    game.public.buzzOpensAt = null;
    game.public.lockouts = clearedFlags(game.public.lockouts);
    game.public.guessed = clearedFlags(game.public.guessed);
    game.public.doublePortionWager = null;
    game.meta.phase = nextBoardPhase(game);
    game.meta.updatedAt = now();
    return game;
  });
}

export async function anotherRound(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.mode === 'ffa') throw new Error('Another round is only available in team mode.');
    const clue = currentClue(game);
    const teamIds = activeTeamIds(game);
    const guessed = game.public.guessed ?? {};
    if (!teamIds.every((teamId) => guessed[teamId])) {
      throw new Error('Every remaining team must guess before another round.');
    }

    game.undo = snapshotWith(game, 'anotherRound');
    // Refund only what each team actually lost, so a team already at 0 does not gain points.
    teamIds.forEach((teamId) => {
      game.teams[teamId].score += game.public.deductions?.[teamId] ?? clue.value;
    });
    game.public.lockouts = clearedFlags(game.public.lockouts);
    game.public.guessed = clearedFlags(game.public.guessed);
    game.public.buzz = null;
    game.public.buzzOpensAt = null;
    game.public.buzzOpenedAt = serverNow();
    // Every team has already guessed, so another round always starts at the lowest cost.
    game.public.buzzOpenMsBefore = SLOW_BUZZ_MAX_MS;
    game.meta.phase = 'buzzOpen';
    game.meta.updatedAt = now();
    return game;
  });
}

export async function setDoublePortionWager(code: string, uid: string, wager: number): Promise<void> {
  const [meta, gamePublic] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readGameChild<GamePublic>(code, 'public'),
  ]);
  if (!meta || !gamePublic) throw new Error('Room not found.');
  const clue = gamePublic.currentClue;
  if (!clue) throw new Error('No clue is currently active.');
  if (!clue.doublePortion || meta.phase !== 'doublePortion') throw new Error('No Double Portion is active.');
  if (uid !== gamePublic.controlPlayerId && uid !== meta.hostId) {
    throw new Error('Only the controlling player can wager.');
  }
  if (isPlacedWager(gamePublic.doublePortionWager)) {
    throw new Error('The wager is locked.');
  }

  const controlPlayer = await readPlayer(code, gamePublic.controlPlayerId);
  if (!controlPlayer.teamId) throw new Error('Player is not on a team.');
  const team = await readGameChild<Team>(code, `teams/${controlPlayer.teamId}`);
  if (!team) throw new Error('Team not found.');

  const maxWager = maxDoublePortionWager(team.score, meta.round);
  try {
    await set(
      ref(getRtdb(), gamePath(code, 'public/doublePortionWager')),
      clamp(Math.floor(wager), WAGER_FLOOR, maxWager),
    );
  } catch (err) {
    if (isPermissionDenied(err)) throw new Error('The wager is locked.');
    throw err;
  }
}

export async function revealDoublePortionClue(code: string, hostId: string): Promise<void> {
  let revealed = false;
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    revealed = false;
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'doublePortion') return game;
    if (!isPlacedWager(game.public.doublePortionWager)) return game;
    const clue = game.public.currentClue;
    if (!clue?.doublePortion || clue.text) return game;
    const text = game.hostOnly?.clues?.[clue.round]?.[clue.cat]?.[clue.row] ?? '';
    if (!text) throw new Error('The Double Portion clue is missing.');
    game.public.currentClue = { ...clue, text };
    game.meta.updatedAt = now();
    revealed = true;
    return game;
  });
  if (revealed) await clearConfer(code);
}

export async function judgeDoublePortion(code: string, hostId: string, correct: boolean): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    const clue = currentClue(game);
    const wager = game.public.doublePortionWager;
    if (!isPlacedWager(wager)) throw new Error('Set a wager before judging.');
    if (!clue.text) throw new Error('Wait for the clue to be revealed.');
    const teamId = getPlayerTeam(game, game.public.controlPlayerId);
    game.undo = snapshotWith(game, 'doublePortion');
    game.teams[teamId].score = applyScore(game.teams[teamId].score, correct ? wager : -wager);
    game.public.used = { ...(game.public.used ?? {}), [cellKey(clue.round, clue.cat, clue.row)]: true };
    game.public.currentClue = null;
    game.public.doublePortionWager = null;
    game.public.buzzOpensAt = null;
    game.public.lockouts = clearedFlags(game.public.lockouts);
    game.public.guessed = clearedFlags(game.public.guessed);
    game.meta.phase = nextBoardPhase(game);
    game.meta.updatedAt = now();
    return game;
  });
  await clearConfer(code);
}

export async function undoLast(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (!game.undo) return game;

    Object.entries(game.undo.scores).forEach(([teamId, score]) => {
      if (game.teams[teamId]) game.teams[teamId].score = score;
    });
    // RTDB drops null and empty values from the stored snapshot, and rejects a write that contains undefined.
    game.public.lockouts = game.undo.lockouts ?? {};
    game.public.guessed = game.undo.guessed ?? {};
    game.public.buzz = game.undo.buzz ?? null;
    game.public.buzzOpenedAt = game.undo.buzzOpenedAt ?? null;
    game.public.buzzOpenMsBefore = game.undo.buzzOpenMsBefore ?? null;
    game.public.controlPlayerId = game.undo.controlPlayerId;
    game.public.used = game.undo.used ?? {};
    game.public.currentClue = game.undo.currentClue ?? null;
    game.public.doublePortionWager = game.undo.doublePortionWager ?? null;
    game.public.revealedAnswer = game.undo.revealedAnswer ?? null;
    game.public.correctBuzzes = game.undo.correctBuzzes ?? {};
    game.meta.phase = game.undo.phase;
    game.meta.round = game.undo.currentClue?.round ?? game.meta.round;
    game.meta.updatedAt = now();
    game.undo = null;
    return game;
  });
}

async function writeConferral(code: string, uid: string, action: () => Promise<void>): Promise<void> {
  const meta = await readGameChild<GameMeta>(code, 'meta');
  if (meta?.hostId === uid) {
    throw new Error(
      'This device is signed in as the host, so team conferral is blocked. Open the join link in a fresh browser (or sign out first) and join as a player.',
    );
  }
  try {
    await action();
  } catch (err) {
    if (isPermissionDenied(err)) {
      throw new Error(
        'Could not update team conferral. If this device was used to host, sign out and join again as a player.',
      );
    }
    throw err;
  }
}

export async function proposeAnswer(code: string, uid: string, text: string): Promise<void> {
  const teamId = await readPlayerTeamId(code, uid);
  await assertConferralOpen(code, teamId);
  await writeConferral(code, uid, () =>
    set(ref(getRtdb(), conferRoot(code, `${teamId}/${uid}`)), { text }),
  );
}

export async function unproposeAnswer(code: string, uid: string): Promise<void> {
  const teamId = await readPlayerTeamId(code, uid);
  await assertConferralOpen(code, teamId);
  await writeConferral(code, uid, () => remove(ref(getRtdb(), conferRoot(code, `${teamId}/${uid}`))));
}

export async function upvoteProposal(code: string, uid: string, proposalUid: string): Promise<void> {
  if (uid === proposalUid) throw new Error('You cannot upvote your own proposal.');
  const teamId = await readPlayerTeamId(code, uid);
  await assertConferralOpen(code, teamId);
  await writeConferral(code, uid, () =>
    set(ref(getRtdb(), conferRoot(code, `${teamId}/${proposalUid}/voteUids/${uid}`)), true),
  );
}

export async function startLastTrumpet(
  code: string,
  hostId: string,
  lastTrumpet?: { category: string; clue: string },
): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (!canStartLastTrumpet(game.meta.phase)) {
      throw new Error('The Last Trumpet cannot start from this screen.');
    }
    const category = lastTrumpetCategoryText(game, lastTrumpet?.category);
    const clue = lastTrumpetClueText(game, lastTrumpet?.clue);
    if (game.hostOnly) {
      game.hostOnly.lastTrumpetCategory = category;
      game.hostOnly.clues = { ...game.hostOnly.clues, lastTrumpet: clue };
    }
    const eligible = activeTeamIds(game).filter((teamId) => game.teams[teamId].score > 0);
    game.meta.phase = 'lastTrumpetWager';
    game.public.currentClue = null;
    game.public.revealedAnswer = null;
    game.public.buzz = null;
    game.public.buzzOpensAt = null;
    game.public.lockouts = clearedFlags(game.public.lockouts);
    game.public.guessed = clearedFlags(game.public.guessed);
    game.public.doublePortionWager = null;
    game.public.lastTrumpetCategory = category;
    game.public.lastTrumpetClue = null;
    game.public.lastTrumpetLocked = false;
    game.public.revealQueue = [];
    game.public.revealIndex = 0;
    game.lastTrumpet = Object.fromEntries(
      eligible.map((teamId) => [teamId, emptyLastTrumpetSubmit()]),
    );
    game.undo = null;
    game.meta.updatedAt = now();
    return game;
  });
  const meta = await readGameChild<GameMeta>(code, 'meta');
  recordDisplayed(meta?.setId, [LAST_TRUMPET_DISPLAYED_KEY]);
  await clearConfer(code);
}

async function readEligibleLastTrumpetTeam(code: string, uid: string): Promise<{ teamId: string; max: number }> {
  const [meta, player] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readPlayer(code, uid),
  ]);
  if (!meta) throw new Error('Room not found.');
  if (!player.teamId) throw new Error('Player is not on a team.');
  const team = await readGameChild<Team>(code, `teams/${player.teamId}`);
  const max = Math.max(0, team?.score ?? 0);
  if (max <= 0) throw new Error('This team sits out The Last Trumpet.');
  return { teamId: player.teamId, max };
}

export async function submitLastTrumpetWager(code: string, uid: string, wager: number): Promise<void> {
  const [meta, { teamId, max }] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readEligibleLastTrumpetTeam(code, uid),
  ]);
  if (!meta) throw new Error('Room not found.');
  if (meta.phase !== 'lastTrumpetWager') throw new Error('Wagers are locked.');
  await update(ref(getRtdb(), gamePath(code, `lastTrumpet/${teamId}`)), {
    wager: clamp(Math.floor(wager), 0, max),
    wagerBy: uid,
  });
}

export async function submitLastTrumpetAnswer(code: string, uid: string, answer: string): Promise<void> {
  const [meta, { teamId }] = await Promise.all([
    readGameChild<GameMeta>(code, 'meta'),
    readEligibleLastTrumpetTeam(code, uid),
  ]);
  if (!meta) throw new Error('Room not found.');
  if (meta.phase !== 'lastTrumpetAnswer') throw new Error('The Last Trumpet is not accepting answers.');
  await update(ref(getRtdb(), gamePath(code, `lastTrumpet/${teamId}`)), {
    answer,
    answerBy: uid,
  });
}

export async function lockLastTrumpetWagers(code: string, hostId: string, clueFallback = ''): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'lastTrumpetWager') {
      throw new Error('Wagers are not open.');
    }
    const clue = lastTrumpetClueText(game, clueFallback);
    if (!clue) throw new Error('The Last Trumpet clue is missing.');
    game.meta.phase = 'lastTrumpetAnswer';
    game.public.lastTrumpetClue = clue;
    game.meta.updatedAt = now();
    return game;
  });
  await clearConfer(code);
}

export async function lockLastTrumpetAnswers(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (game.meta.phase !== 'lastTrumpetAnswer') {
      throw new Error('Lock wagers before locking answers.');
    }
    const queue: RevealEntry[] = activeTeamIds(game)
      .filter((teamId) => game.teams[teamId].score > 0)
      .sort((a, b) => game.teams[a].score - game.teams[b].score)
      .map((teamId) => ({
        teamId,
        wager: game.lastTrumpet?.[teamId]?.wager ?? 0,
        answer: game.lastTrumpet?.[teamId]?.answer ?? '',
        judged: 'pending',
      }));

    game.meta.phase = 'lastTrumpetReveal';
    game.public.lastTrumpetLocked = true;
    game.public.revealQueue = queue;
    game.public.revealIndex = 0;
    game.meta.updatedAt = now();
    return game;
  });
}

/** Judges the team at `expectedIndex`, the one the host was looking at. Does nothing if the reveal has moved on. */
export async function judgeLastTrumpet(
  code: string,
  hostId: string,
  correct: boolean,
  expectedIndex?: number,
): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    const index = game.public.revealIndex ?? 0;
    if (expectedIndex !== undefined && expectedIndex !== index) return game;
    const entry = game.public.revealQueue?.[index];
    if (!entry) return game;

    const team = game.teams[entry.teamId];
    team.score = applyScore(team.score, correct ? entry.wager : -entry.wager);
    game.public.revealQueue[index] = {
      ...entry,
      judged: correct ? 'correct' : 'incorrect',
    };
    game.public.revealIndex = index + 1;
    game.meta.phase = index + 1 >= game.public.revealQueue.length ? 'ended' : 'lastTrumpetReveal';
    game.meta.updatedAt = now();
    return game;
  });
}

/** Wagers depend on the score, so it must not move while The Last Trumpet collects wagers and answers. */
export function canAdjustScores(phase: Phase | undefined): boolean {
  return Boolean(phase) && phase !== 'lobby' && phase !== 'lastTrumpetWager' && phase !== 'lastTrumpetAnswer';
}

/** Lets the host correct a mistake. Undo skips over it: undoing an earlier judgment keeps the correction. */
export async function adjustTeamScore(code: string, hostId: string, teamId: string, delta: number): Promise<void> {
  if (!Number.isSafeInteger(delta)) throw new Error('Enter a whole number of points.');
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    if (!canAdjustScores(game.meta.phase)) throw new Error('Scores cannot change right now.');
    const team = game.teams?.[teamId];
    if (!team) throw new Error('Team not found.');
    team.score = applyScore(team.score, delta);
    const undoScore = game.undo?.scores?.[teamId];
    if (game.undo && undoScore !== undefined) game.undo.scores[teamId] = applyScore(undoScore, delta);
    game.meta.updatedAt = now();
    return game;
  });
}

export async function reassignControl(code: string, hostId: string, playerId: string): Promise<void> {
  const game = await readGame(code);
  if (!game) throw new Error('Room not found.');
  assertHost(game, hostId);
  await update(ref(getRtdb(), gamePath(code)), {
    'public/controlPlayerId': playerId,
    'meta/updatedAt': now(),
  });
}

export async function playAgain(code: string, hostId: string): Promise<void> {
  await runTransaction(ref(getRtdb(), gamePath(code)), (game: GameState | null) => {
    if (!game) throw new Error('Room not found.');
    assertHost(game, hostId);
    Object.values(game.teams ?? {}).forEach((team) => {
      if (team) team.score = 0;
    });
    game.meta.phase = 'board';
    game.meta.round = 'round1';
    game.meta.updatedAt = now();
    game.public = {
      ...game.public,
      used: {},
      currentClue: null,
      controlPlayerId: pickRoundOneControl(game),
      buzz: null,
      buzzOpensAt: null,
      buzzOpenedAt: null,
      buzzOpenMsBefore: null,
      lockouts: clearedFlags(game.public.lockouts),
      guessed: clearedFlags(game.public.guessed),
      doublePortionWager: null,
      lastTrumpetCategory: null,
      lastTrumpetClue: null,
      lastTrumpetLocked: false,
      revealedAnswer: null,
      revealQueue: [],
      revealIndex: 0,
      correctBuzzes: {},
      buzzHandicaps: {},
    };
    game.undo = null;
    game.lastTrumpet = {};
    if (game.hostOnly) {
      game.hostOnly = {
        ...game.hostOnly,
        doublePortion: assignDoublePortions(game.public),
      };
    }
    return game;
  });
  await clearConfer(code);
}

export async function endGame(code: string, hostId: string): Promise<void> {
  const game = await readGame(code);
  if (!game) return;
  assertHost(game, hostId);
  await clearConfer(code);
  await remove(ref(getRtdb(), gamePath(code)));
}

export async function getGameSnapshot(code: string): Promise<DataSnapshot> {
  return get(ref(getRtdb(), gamePath(code)));
}

export { clearConferUpdates, scoreUpdates };
