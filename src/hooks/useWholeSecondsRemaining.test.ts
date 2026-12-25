// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useWholeSecondsRemaining } from './useWholeSecondsRemaining';

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('counts down in whole seconds and stops at 0', () => {
  const until = Date.now() + 2500;
  const { result } = renderHook(() => useWholeSecondsRemaining(until));
  wait(0);
  expect(result.current).toBe(3);
  wait(1000);
  expect(result.current).toBe(2);
  wait(5000);
  expect(result.current).toBe(0);
});

it('is null without a deadline', () => {
  const { result } = renderHook(() => useWholeSecondsRemaining(null));
  wait(1000);
  expect(result.current).toBeNull();
});
