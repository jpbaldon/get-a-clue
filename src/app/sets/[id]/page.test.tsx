// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { getSet, saveSet } from '@/lib/sets-api';
import { completeSet } from '@/test/fixtures';

import SetEditorPage from './page';

vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { useParams: () => ({ id: 'set1' }), useRouter: () => router };
});
vi.mock('@/hooks/useAuth', () => {
  const auth = { user: { uid: 'host' }, loading: false };
  return { useAuth: () => auth };
});
vi.mock('@/lib/sets-api', () => ({ getSet: vi.fn(), saveSet: vi.fn(async () => 'set1') }));

afterEach(cleanup);

const choose = (count: number) =>
  fireEvent.change(screen.getByLabelText('Categories per round'), { target: { value: String(count) } });
const save = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save set' })));

it('changes the category count of an unfinished set without losing the sixth category', async () => {
  const set = completeSet(6);
  set.round1.clues[0][0].answer = '';
  vi.mocked(getSet).mockResolvedValue(set);
  render(<SetEditorPage />);
  await screen.findByDisplayValue('round1 clue 5:4');

  choose(5);
  expect(screen.queryByDisplayValue('round1 clue 5:4')).toBeNull();
  expect(screen.queryByText(/saved but not played/)).not.toBeNull();
  fireEvent.change(screen.getByDisplayValue('round1 clue 4:4'), { target: { value: 'edited' } });
  await save();
  const saved = vi.mocked(saveSet).mock.calls[0][0];
  expect(saved.categoryCount).toBe(5);
  expect(saved.round1.clues[4][4].text).toBe('edited');
  expect(saved.round1.clues[5]).toEqual(set.round1.clues[5]);
  expect(saved.round2.categories).toHaveLength(6);

  choose(6);
  expect(screen.queryByDisplayValue('round1 clue 5:4')).not.toBeNull();
  expect(screen.queryByText(/saved but not played/)).toBeNull();
});
