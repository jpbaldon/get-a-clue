// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openBuzzing } from '@/lib/game';
import type { Phase } from '@/lib/types';

import { useOpenBuzzingWhenDue } from './useOpenBuzzingWhenDue';

vi.mock('@/lib/game', () => ({ openBuzzing: vi.fn(async () => undefined) }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('opens buzzing once, when the delay ends', () => {
  const opensAt = Date.now() + 3000;
  renderHook(() => useOpenBuzzingWhenDue('ABC234', 'host', 'clue', opensAt));
  vi.advanceTimersByTime(2999);
  expect(openBuzzing).not.toHaveBeenCalled();
  vi.advanceTimersByTime(5000);
  expect(openBuzzing).toHaveBeenCalledExactlyOnceWith('ABC234', 'host');
});

it('is cancelled if the clue closes first', () => {
  const opensAt = Date.now() + 3000;
  const { rerender } = renderHook(({ phase }) => useOpenBuzzingWhenDue('ABC234', 'host', phase, opensAt), {
    initialProps: { phase: 'clue' as Phase },
  });
  rerender({ phase: 'board' });
  vi.advanceTimersByTime(5000);
  expect(openBuzzing).not.toHaveBeenCalled();
});
