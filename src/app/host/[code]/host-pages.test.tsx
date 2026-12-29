// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { HOST_DEVICE_HEARTBEAT_MS } from '@/lib/constants';
import { claimHostDevice } from '@/lib/game';

import HostBoardPage from './board/page';
import HostControlPage from './control/page';

vi.mock('next/navigation', () => ({
  useParams: () => ({ code: 'abc234' }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/hooks/useAuth', () => {
  const auth = { user: { uid: 'host' }, loading: false };
  return { useAuth: () => auth };
});
vi.mock('@/hooks/useGame', () => {
  const result = { game: { meta: { phase: 'lobby' } }, loading: false };
  return { useBoardGame: () => result, useHostGame: () => result };
});
vi.mock('@/lib/game', () => ({
  claimHostDevice: vi.fn(),
  getHostDeviceId: () => 'device',
  hostOpenGame: async () => true,
}));
vi.mock('@/lib/sets-api', () => ({ getSet: vi.fn() }));
vi.mock('@/components/HostBoard', () => ({ HostBoard: () => <p>Screen</p> }));
vi.mock('@/components/HostLobby', () => ({ HostLobby: () => <p>Screen</p> }));
vi.mock('@/components/HostControl', () => ({ HostControl: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it.each([['board', HostBoardPage], ['control', HostControlPage]])(
  'the %s page drops its error once a heartbeat claims the screen',
  async (_role, Page) => {
    const inUse = new Error('Use a second device.');
    vi.mocked(claimHostDevice)
      .mockRejectedValueOnce(inUse)
      .mockRejectedValueOnce(inUse)
      .mockResolvedValue(undefined);
    render(<Page />);
    await act(() => vi.advanceTimersByTimeAsync(HOST_DEVICE_HEARTBEAT_MS));
    expect(screen.queryByText('Use a second device.')).not.toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(HOST_DEVICE_HEARTBEAT_MS));
    expect(screen.queryByText('Use a second device.')).toBeNull();
    expect(screen.queryByText('Screen')).not.toBeNull();
  },
);
