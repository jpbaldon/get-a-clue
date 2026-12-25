// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { BuzzOpensIn } from './BuzzOpensIn';

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('counts down to 1, then says to wait for gold until buzzing opens', () => {
  const opensAt = Date.now() + 2000;
  const { container, rerender } = render(<BuzzOpensIn phase="clue" buzzOpensAt={opensAt} />);
  wait(0);
  expect(container.textContent).toBe('Buzzing in 2');
  wait(1800);
  expect(container.textContent).toBe('Buzzing in 1');
  wait(200);
  expect(container.textContent).toBe('Wait for gold...');
  wait(5000);
  expect(container.textContent).toBe('Wait for gold...');

  rerender(<BuzzOpensIn phase="buzzOpen" buzzOpensAt={null} />);
  expect(container.textContent).toBe('');
});
