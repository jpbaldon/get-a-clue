// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { BuzzButton } from './BuzzButton';

const onBuzz = vi.fn();
const props = { code: 'ABC234', uid: 'ann', clueKey: 'round1:0:0', cooldownSeconds: 2, onBuzz };
const button = () => screen.getByRole('button', { name: 'BUZZ' });
const tap = () => fireEvent.click(button());
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  onBuzz.mockClear();
  localStorage.clear();
  // jsdom has no Web Animations API.
  Element.prototype.animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('buzzes when live', () => {
  render(<BuzzButton {...props} live />);
  tap();
  expect(onBuzz).toHaveBeenCalledOnce();
});

it('blocks buzzing for the cooldown after an early tap', () => {
  const { rerender } = render(<BuzzButton {...props} live={false} />);
  tap();
  rerender(<BuzzButton {...props} live />);

  wait(1900);
  expect(button().getAttribute('aria-disabled')).toBe('true');
  tap();
  // That tap was early too, so the cooldown started over.
  wait(1900);
  tap();
  expect(onBuzz).not.toHaveBeenCalled();

  wait(2000);
  expect(button().getAttribute('aria-disabled')).toBe('false');
  tap();
  expect(onBuzz).toHaveBeenCalledOnce();
});

it('keeps the cooldown after a reload, but not for the next clue', () => {
  const beforeReload = render(<BuzzButton {...props} live={false} />);
  tap();
  beforeReload.unmount();

  const afterReload = render(<BuzzButton {...props} live />);
  tap();
  expect(onBuzz).not.toHaveBeenCalled();
  afterReload.unmount();

  render(<BuzzButton {...props} clueKey="round1:0:1" live />);
  tap();
  expect(onBuzz).toHaveBeenCalledOnce();
});

it('has no penalty when the cooldown is 0', () => {
  const { rerender } = render(<BuzzButton {...props} cooldownSeconds={0} live={false} />);
  tap();
  rerender(<BuzzButton {...props} cooldownSeconds={0} live />);
  tap();
  expect(onBuzz).toHaveBeenCalledOnce();
});
