// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useLiveAfter } from './useLiveAfter';

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('is live at once without a delay', () => {
  const { result, rerender } = renderHook(({ live }) => useLiveAfter(live, 0), { initialProps: { live: false } });
  expect(result.current).toBe(false);
  rerender({ live: true });
  expect(result.current).toBe(true);
});

it('waits out the full delay each time buzzing opens', () => {
  const { result, rerender } = renderHook(({ live }) => useLiveAfter(live, 400), { initialProps: { live: true } });
  wait(399);
  expect(result.current).toBe(false);
  wait(1);
  expect(result.current).toBe(true);

  // Another player buzzes, answers wrong, and buzzing opens again.
  rerender({ live: false });
  expect(result.current).toBe(false);
  rerender({ live: true });
  expect(result.current).toBe(false);
  wait(400);
  expect(result.current).toBe(true);
});

it('stays off if another player buzzes during the delay', () => {
  const { result, rerender } = renderHook(({ live }) => useLiveAfter(live, 400), { initialProps: { live: true } });
  wait(200);
  rerender({ live: false });
  wait(1000);
  expect(result.current).toBe(false);
});
