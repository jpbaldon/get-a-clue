// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { MIN_LOCK_MS, SLOW_ACTION_MESSAGE, SLOW_ACTION_MS, useGameAction } from './useGameAction';

const passTime = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('drops a second tap, even just after the first action finished', async () => {
  const { result } = renderHook(() => useGameAction());
  const action = vi.fn(async () => undefined);

  act(() => void result.current.run(action));
  await passTime(MIN_LOCK_MS - 1);
  expect(result.current.pending).toBe(true);
  act(() => void result.current.run(action));
  expect(action).toHaveBeenCalledTimes(1);

  await passTime(1);
  expect(result.current.pending).toBe(false);
  act(() => void result.current.run(action));
  expect(action).toHaveBeenCalledTimes(2);
});

it('shows why an action failed, until the next one', async () => {
  const { result } = renderHook(() => useGameAction());
  act(() => void result.current.run(async () => Promise.reject(new Error('Room not found.'))));
  await passTime(MIN_LOCK_MS);
  expect(result.current.error).toBe('Room not found.');

  act(() => void result.current.run(async () => undefined));
  expect(result.current.error).toBe('');
});

it('unlocks with a warning when an action hangs, and clears the warning if it finishes', async () => {
  const { result } = renderHook(() => useGameAction());
  let finish = () => {};
  act(() => void result.current.run(() => new Promise<void>((resolve) => { finish = resolve; })));
  await passTime(SLOW_ACTION_MS);
  expect(result.current).toMatchObject({ pending: false, error: SLOW_ACTION_MESSAGE });

  await act(async () => finish());
  expect(result.current.error).toBe('');
});

it('shows a late failure even after the warning was dismissed', async () => {
  const { result } = renderHook(() => useGameAction());
  let fail = () => {};
  act(() => void result.current.run(() => new Promise<void>((_, reject) => { fail = () => reject(new Error('Room not found.')); })));
  await passTime(SLOW_ACTION_MS);
  act(() => result.current.clearError());

  await act(async () => fail());
  expect(result.current.error).toBe('Room not found.');
});

it('saves every quick settings change', async () => {
  const { result } = renderHook(() => useGameAction());
  const change = vi.fn(async () => undefined);
  await act(async () => {
    void result.current.save(change);
    void result.current.save(change);
  });
  expect(change).toHaveBeenCalledTimes(2);
});

it('clears an old error when a save starts, and when the scope changes', async () => {
  const { result, rerender } = renderHook(({ scope }) => useGameAction(scope), { initialProps: { scope: 'clue 1' } });
  const fail = async () => Promise.reject(new Error('Buzzing is not open.'));

  await act(async () => result.current.save(fail));
  expect(result.current.error).toBe('Buzzing is not open.');
  act(() => void result.current.save(() => new Promise<void>(() => {})));
  expect(result.current.error).toBe('');

  await act(async () => result.current.save(fail));
  rerender({ scope: 'clue 1' });
  expect(result.current.error).toBe('Buzzing is not open.');
  rerender({ scope: 'clue 2' });
  expect(result.current.error).toBe('');
});
