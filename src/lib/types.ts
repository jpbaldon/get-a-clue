import type { CATEGORY_COUNT_OPTIONS } from './constants';

export type CategoryCount = (typeof CATEGORY_COUNT_OPTIONS)[number];
export type GameMode = 'ffa' | 'teams';
export type RoundId = 'round1' | 'round2';
export type Phase =
  | 'lobby'
  | 'board'
  | 'clue'
  | 'buzzOpen'
  | 'answering'
  | 'doublePortion'
  | 'answerRevealed'
  | 'lastTrumpetWager'
  | 'lastTrumpetAnswer'
  | 'lastTrumpetReveal'
  | 'ended';

export interface Clue {
  text: string;
  answer: string;
  doublePortion: boolean;
}

export interface RoundData {
  categories: string[];
  values: number[];
  clues: Clue[][];
}

export interface LastTrumpetData {
  category: string;
  clue: string;
  answer: string;
}

export interface QuestionSet {
  id: string;
  ownerId: string;
  title: string;
  updatedAt: number;
  /** Categories played per round. Any after these are saved with the set but not played. */
  categoryCount: CategoryCount;
  round1: RoundData;
  round2: RoundData;
  lastTrumpet: LastTrumpetData;
  /** Cell keys (`round:cat:row`) plus `lastTrumpet` for clues opened in a live game. */
  displayedKeys: string[];
}

export interface PublicClue {
  round: RoundId;
  cat: number;
  row: number;
  text: string;
  value: number;
  doublePortion: boolean;
}

export interface Buzz {
  teamId: string;
  playerId: string;
  /** Server time, so it can be compared with `buzzOpenedAt`. */
  at: number;
}

export interface Player {
  name: string;
  teamId: string;
  connected: boolean;
}

export interface Team {
  name: string;
  color: string;
  score: number;
  memberUids: Record<string, boolean>;
}

export interface Proposal {
  text: string;
  voteUids: Record<string, boolean>;
}

export interface LastTrumpetSubmit {
  wager: number;
  answer: string;
  wagerBy: string;
  answerBy: string;
}

export interface RevealEntry {
  teamId: string;
  wager: number;
  answer: string;
  judged: 'pending' | 'correct' | 'incorrect';
}

export interface GameMeta {
  hostId: string;
  setId: string;
  setTitle: string;
  phase: Phase;
  round: RoundId;
  roomCode: string;
  maxPlayers: number;
  mode: GameMode;
  teamCount: number;
  buzzOnReveal: boolean;
  /** Regular clues wait this many whole seconds, then buzzing opens. Ignored if buzzOnReveal is on. */
  buzzOnDelay: boolean;
  buzzDelaySeconds: number;
  /** Whole seconds a player must wait after tapping the buzzer while it cannot accept a buzz. */
  buzzCooldownSeconds: number;
  /** Team games: the longest extra wait, in seconds, for players who out-buzz their teammates. 0 turns it off. */
  buzzHandicapMaxSeconds: number;
  /** Wrong answers on regular clues cost less the longer buzzing had been open on the clue. */
  slowBuzzDiscount: boolean;
  /** Lobby: contestants cannot change teams. Host and auto-balance still can. */
  teamsLocked: boolean;
  updatedAt: number;
  createdAt: number;
}

export interface GamePublic {
  used: Record<string, boolean>;
  currentClue: PublicClue | null;
  controlPlayerId: string;
  buzz: Buzz | null;
  /** Epoch ms when delayed buzzing should open. Null if no delay is running. */
  buzzOpensAt: number | null;
  /** Server time when buzzing last opened. */
  buzzOpenedAt?: number | null;
  /** How long buzzing was open on this clue before `buzzOpenedAt`, in ms. Time spent answering is left out. */
  buzzOpenMsBefore?: number | null;
  lockouts: Record<string, boolean>;
  guessed: Record<string, boolean>;
  /**
   * Points each team actually lost on its latest wrong guess (less than the clue value if the score hit 0).
   * Only meaningful for teams in `guessed`; stale entries are overwritten on the next wrong guess.
   */
  deductions?: Record<string, number>;
  /** Regular clues each player has buzzed in on and answered correctly this game, by uid. */
  correctBuzzes?: Record<string, number>;
  /** Extra ms each player waits for a live buzzer on the current clue, by uid. Players without a wait are left out. */
  buzzHandicaps?: Record<string, number>;
  doublePortionWager: number | null;
  lastTrumpetCategory: string | null;
  lastTrumpetClue: string | null;
  lastTrumpetLocked: boolean;
  revealedAnswer: string | null;
  revealQueue: RevealEntry[];
  revealIndex: number;
  round1Categories: string[];
  round2Categories: string[];
  round1Values: number[];
  round2Values: number[];
  boardReady: boolean;
  controlReady: boolean;
}

export interface UndoSnapshot {
  kind: 'incorrect' | 'correct' | 'anotherRound' | 'revealSkip' | 'doublePortion';
  scores: Record<string, number>;
  lockouts: Record<string, boolean>;
  guessed: Record<string, boolean>;
  buzz: Buzz | null;
  controlPlayerId: string;
  used: Record<string, boolean>;
  phase: Phase;
  currentClue: PublicClue | null;
  doublePortionWager: number | null;
  revealedAnswer: string | null;
  buzzOpenedAt?: number | null;
  buzzOpenMsBefore?: number | null;
  correctBuzzes?: Record<string, number>;
}

export interface HostDeviceClaim {
  deviceId: string;
  at: number;
}

export interface HostDevices {
  board?: HostDeviceClaim;
  control?: HostDeviceClaim;
}

export interface HostOnly {
  answers: {
    round1: string[][];
    round2: string[][];
    lastTrumpet: string;
  };
  clues: {
    round1: string[][];
    round2: string[][];
    lastTrumpet: string;
  };
  lastTrumpetCategory: string;
  doublePortion: Record<string, boolean>;
}

export interface GameState {
  meta: GameMeta;
  public: GamePublic;
  players: Record<string, Player>;
  teams: Record<string, Team>;
  lastTrumpet: Record<string, LastTrumpetSubmit>;
  hostOnly: HostOnly | null;
  hostDevices: HostDevices;
  undo: UndoSnapshot | null;
}

export function cellKey(round: RoundId, cat: number, row: number): string {
  return `${round}:${cat}:${row}`;
}
