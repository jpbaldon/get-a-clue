// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PLAYER_NAME_KEY } from '@/lib/constants';
import { joinGame, type PlayerGameView } from '@/lib/game';
import { makeGame } from '@/test/fixtures';

import PlayerRoomPage from './page';

const TAKEN = 'That name is already in this room.';
const mocks = vi.hoisted(() => ({ game: null as unknown }));

vi.mock('next/navigation', () => ({ useParams: () => ({ code: 'abc234' }) }));
vi.mock('@/hooks/useAuth', () => {
  const auth = { user: { uid: 'me', isAnonymous: true }, loading: false, signInAsPlayer: async () => undefined };
  return { useAuth: () => auth };
});
vi.mock('@/hooks/useGame', () => ({ usePlayerGame: () => ({ game: mocks.game, loading: false }) }));
vi.mock('@/lib/game', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/game')>()),
  joinGame: vi.fn(async () => undefined),
  setPlayerConnected: vi.fn(async () => undefined),
}));
vi.mock('@/components/PlayerLobby', () => ({ PlayerLobby: () => <p>In the lobby</p> }));
vi.mock('@/components/PlayerPlay', () => ({ PlayerPlay: () => <p>In the game</p> }));

/** The room, once this player is in it. */
function room(phase: 'lobby' | 'board', myName: string): PlayerGameView {
  const { meta, public: gamePublic, players, teams } = makeGame();
  return {
    meta: { ...meta, phase },
    public: gamePublic,
    players: { ...players, me: { name: myName, teamId: 'team1', connected: true } },
    teams,
    myConfer: {},
    myLastTrumpet: null,
  };
}

const settle = () => act(async () => undefined);
const typeName = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value } });
const pressContinue = () => fireEvent.click(screen.getByRole('button', { name: 'Continue as player' }));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
afterEach(cleanup);

it('joins under a new name only on the button press, and then shows no error', async () => {
  // The room has not loaded yet, so only the server knows that the name is taken.
  mocks.game = null;
  vi.mocked(joinGame).mockRejectedValueOnce(new Error(TAKEN));
  const { rerender } = render(<PlayerRoomPage />);
  typeName('Ann');
  pressContinue();
  await settle();
  expect(screen.queryByText(TAKEN)).not.toBeNull();

  typeName('Anna');
  await settle();
  expect(screen.queryByText(TAKEN)).toBeNull();
  expect(joinGame).toHaveBeenCalledTimes(1);

  typeName('Annabel');
  pressContinue();
  await settle();
  expect(joinGame).toHaveBeenCalledTimes(2);
  expect(joinGame).toHaveBeenLastCalledWith('ABC234', 'me', 'Annabel');

  mocks.game = room('lobby', 'Annabel');
  rerender(<PlayerRoomPage />);
  await settle();
  expect(screen.queryByText('In the lobby')).not.toBeNull();
  expect(screen.queryByText(TAKEN)).toBeNull();
  expect(joinGame).toHaveBeenCalledTimes(2);
});

it('rejoins by itself after a reload during a game', async () => {
  localStorage.setItem(PLAYER_NAME_KEY, 'Mia');
  mocks.game = room('board', 'Mia');
  render(<PlayerRoomPage />);
  await settle();
  expect(joinGame).toHaveBeenCalledExactlyOnceWith('ABC234', 'me', 'Mia');
  expect(screen.queryByText('In the game')).not.toBeNull();
});

it('rejoins under the name it has in the room if the stored one belongs to someone else', async () => {
  localStorage.setItem(PLAYER_NAME_KEY, 'Ann');
  mocks.game = room('lobby', 'Mia');
  render(<PlayerRoomPage />);
  await settle();
  expect(joinGame).toHaveBeenCalledExactlyOnceWith('ABC234', 'me', 'Mia');
});
