// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { saveSetChanges } from '@/lib/sets-api';
import { completeSet } from '@/test/fixtures';

import SetEditorPage from './page';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'set1' }),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/lib/sets-api', () => ({
  getSet: async () => completeSet(),
  saveSetChanges: vi.fn(async () => undefined),
}));

const settle = () => act(async () => undefined);
const rename = (title: string) => fireEvent.change(screen.getByDisplayValue('Test Set'), { target: { value: title } });
const savedTitles = () => vi.mocked(saveSetChanges).mock.calls.map(([, after]) => after.title);
/** Whether the browser would ask before closing the tab. */
const asksBeforeClosing = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(async () => {
  cleanup();
  await settle();
  vi.restoreAllMocks();
});

it('saves when the tab is hidden', async () => {
  render(<SetEditorPage />);
  await settle();
  rename('Hidden');
  expect(screen.queryByText('Unsaved changes')).not.toBeNull();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  fireEvent(document, new Event('visibilitychange'));
  await settle();
  expect(savedTitles()).toEqual(['Hidden']);
  expect(screen.queryByText('All changes saved')).not.toBeNull();
});

it('asks before the tab closes only while there are unsaved changes', async () => {
  render(<SetEditorPage />);
  await settle();
  expect(asksBeforeClosing()).toBe(false);
  rename('Closing');
  expect(asksBeforeClosing()).toBe(true);
  await settle();
  expect(savedTitles()).toEqual(['Closing']);
  expect(asksBeforeClosing()).toBe(false);
});

it('saves before going back, and stays if the host chooses to after a failure', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  vi.mocked(saveSetChanges).mockRejectedValueOnce(new Error('denied'));
  render(<SetEditorPage />);
  await settle();
  rename('Back');
  const back = screen.getByRole('button', { name: 'Back' });
  fireEvent.click(back);
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(mocks.push).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).not.toBeNull();

  fireEvent.click(back);
  await settle();
  expect(savedTitles()).toEqual(['Back', 'Back']);
  expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/sets');
});

it('saves when the host leaves by a link', async () => {
  const { unmount } = render(<SetEditorPage />);
  await settle();
  rename('Left');
  unmount();
  await settle();
  expect(savedTitles()).toEqual(['Left']);
  expect(asksBeforeClosing()).toBe(false);
});
