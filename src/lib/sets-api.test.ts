import { addDoc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { completeSet } from '@/test/fixtures';

import { getSet, listSets, markSetCluesDisplayed, saveSet } from './sets-api';

vi.mock('./firebase', () => ({ getFs: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  arrayUnion: (...items: string[]) => ({ union: items }),
  collection: vi.fn(),
  deleteDoc: vi.fn(),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  query: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
}));

type DocSnapshot = Awaited<ReturnType<typeof getDoc>>;
type ListSnapshot = Awaited<ReturnType<typeof getDocs>>;

const stored = (id: string, data: unknown) => ({ id, exists: () => true, data: () => data }) as unknown as DocSnapshot;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('question sets', () => {
  it.each([5, 6] as const)('with %i categories load back as they were saved', async (categoryCount) => {
    const set = completeSet(categoryCount);
    await saveSet(set);
    const [path, payload] = vi.mocked(setDoc).mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(path).toBe('questionSets/set1');
    // Firestore rejects arrays inside arrays, so clues must be stored as a map.
    expect(payload).toHaveProperty(['round1', 'clues', '2:3', 'text'], 'round1 clue 2:3');

    vi.mocked(getDoc).mockResolvedValue(stored('set1', payload));
    expect(await getSet('set1')).toEqual({ ...set, updatedAt: expect.any(Number) });
  });

  it('are added when they have no id yet', async () => {
    vi.mocked(addDoc).mockResolvedValue({ id: 'new' } as Awaited<ReturnType<typeof addDoc>>);
    expect(await saveSet({ ...completeSet(), id: '' })).toBe('new');
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('get blanks for anything missing in the database', async () => {
    vi.mocked(getDoc).mockResolvedValue(stored('old', { title: 'Old', displayedKeys: ['a', 3, ''] }));
    const set = await getSet('old');
    expect(set).toMatchObject({ title: 'Old', ownerId: '', displayedKeys: ['a'] });
    expect(set?.round1.clues[5][4]).toEqual({ text: '', answer: '', doublePortion: false });
  });

  it.each([undefined, 4, '5'])('play six categories if the saved count is %j', async (categoryCount) => {
    vi.mocked(getDoc).mockResolvedValue(stored('old', { categoryCount }));
    expect((await getSet('old'))?.categoryCount).toBe(6);
  });

  it('are listed newest first', async () => {
    vi.mocked(getDocs).mockResolvedValue({
      docs: [stored('a', { updatedAt: 1 }), stored('b', { updatedAt: 3 }), stored('c', { updatedAt: 2 })],
    } as unknown as ListSnapshot);
    expect((await listSets('me')).map((set) => set.id)).toEqual(['b', 'c', 'a']);
  });
});

it('marks each displayed clue once and skips empty updates', async () => {
  await markSetCluesDisplayed('set1', [' ']);
  await markSetCluesDisplayed('', ['x']);
  expect(updateDoc).not.toHaveBeenCalled();
  await markSetCluesDisplayed('set1', ['x', 'x', 'y']);
  expect(updateDoc).toHaveBeenCalledWith('questionSets/set1', { displayedKeys: { union: ['x', 'y'] } });
});
