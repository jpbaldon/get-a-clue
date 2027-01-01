// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { getSet, saveSetChanges } from '@/lib/sets-api';
import { completeSet } from '@/test/fixtures';

import SetEditorPage from './page';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'set1' }),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/lib/sets-api', () => ({
  getSet: vi.fn(async () => completeSet()),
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

it('changes the category count of an unfinished set without losing the sixth category', async () => {
  const set = completeSet(6);
  set.round1.clues[0][0].answer = '';
  vi.mocked(getSet).mockResolvedValueOnce(set);
  render(<SetEditorPage />);
  await screen.findByDisplayValue('round1 clue 5:4');
  const choose = (count: number) =>
    fireEvent.change(screen.getByLabelText('Categories per round'), { target: { value: String(count) } });

  choose(5);
  expect(screen.queryByDisplayValue('round1 clue 5:4')).toBeNull();
  expect(screen.queryByText(/saved but not played/)).not.toBeNull();
  fireEvent.change(screen.getByDisplayValue('round1 clue 4:4'), { target: { value: 'edited' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
  await settle();
  const [, saved] = vi.mocked(saveSetChanges).mock.calls[0];
  expect(saved.categoryCount).toBe(5);
  expect(saved.round1.clues[4][4].text).toBe('edited');
  expect(saved.round1.clues[5]).toEqual(set.round1.clues[5]);
  expect(saved.round2.categories).toHaveLength(6);

  choose(6);
  expect(screen.queryByDisplayValue('round1 clue 5:4')).not.toBeNull();
  expect(screen.queryByText(/saved but not played/)).toBeNull();
});
