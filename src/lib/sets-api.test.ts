import { addDoc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { completeSet } from '@/test/fixtures';

import { SAMPLE_SET } from './sample-set';
import { createSampleSet, getSet, listSets, markSetCluesDisplayed, saveSetChanges } from './sets-api';
import type { QuestionSet } from './types';

const batch = vi.hoisted(() => ({ update: vi.fn(), commit: vi.fn() }));

vi.mock('./firebase', () => ({ getFs: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  arrayRemove: (...items: string[]) => ({ remove: items }),
  arrayUnion: (...items: string[]) => ({ union: items }),
  collection: vi.fn(),
  deleteDoc: vi.fn(),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  query: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
  writeBatch: () => batch,
}));

type DocSnapshot = Awaited<ReturnType<typeof getDoc>>;
type ListSnapshot = Awaited<ReturnType<typeof getDocs>>;

const stored = (id: string, data: unknown) => ({ id, exists: () => true, data: () => data }) as unknown as DocSnapshot;

beforeEach(() => {
  vi.clearAllMocks();
  batch.update.mockReturnValue(batch);
});

describe('question sets', () => {
  it('load back as they were created', async () => {
    vi.mocked(addDoc).mockResolvedValue({ id: 'new' } as Awaited<ReturnType<typeof addDoc>>);
    expect(await createSampleSet('me')).toBe('new');
    const [, payload] = vi.mocked(addDoc).mock.calls[0] as unknown as [unknown, Record<string, unknown>];
    // Firestore rejects arrays inside arrays, so clues must be stored as a map.
    expect(payload).toHaveProperty(['round1', 'clues', '2:3', 'text'], SAMPLE_SET.round1.clues[2][3].text);

    vi.mocked(getDoc).mockResolvedValue(stored('new', payload));
    expect(await getSet('new')).toEqual({ ...SAMPLE_SET, id: 'new', ownerId: 'me', updatedAt: expect.any(Number) });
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

describe('saving changes to a set', () => {
  /** What is written after `edit` changes a copy of the set. */
  async function writtenBy(edit: (set: QuestionSet) => void, before = completeSet()) {
    const after = structuredClone(before);
    edit(after);
    await saveSetChanges(before, after);
    return vi.mocked(updateDoc).mock.calls[0] as unknown as [string, Record<string, unknown>] | undefined;
  }

  it('writes only the edited clue, and clears its shown mark even if a game added it later', async () => {
    const written = await writtenBy((set) => {
      set.round2.clues[2][3].text = 'New clue';
    });
    expect(written).toEqual([
      'questionSets/set1',
      {
        'round2.clues.2:3': { text: 'New clue', answer: 'round2 answer 2:3', doublePortion: false },
        displayedKeys: { remove: ['round2:2:3'] },
        updatedAt: expect.any(Number),
      },
    ]);
  });

  it('leaves shown marks alone when only names change', async () => {
    const written = await writtenBy((set) => {
      set.title = 'New title';
      set.round1.categories[1] = 'Kings';
    });
    expect(written?.[1]).toEqual({
      title: 'New title',
      'round1.categories': ['Category 1', 'Kings', 'Category 3', 'Category 4', 'Category 5', 'Category 6'],
      updatedAt: expect.any(Number),
    });
  });

  it('saves a new category count without touching the clues', async () => {
    const written = await writtenBy((set) => {
      set.categoryCount = 5;
    }, completeSet(6));
    expect(written?.[1]).toEqual({ categoryCount: 5, updatedAt: expect.any(Number) });
  });

  it('removes only the marks that the host cleared', async () => {
    const written = await writtenBy(
      (set) => {
        set.displayedKeys = ['round1:0:1'];
      },
      { ...completeSet(), displayedKeys: ['round1:0:0', 'round1:0:1'] },
    );
    expect(written?.[1]).toEqual({ displayedKeys: { remove: ['round1:0:0'] }, updatedAt: expect.any(Number) });
  });

  it('puts a mark back when its edit was undone after a save, along with other changes', async () => {
    const before = { ...completeSet(), displayedKeys: ['round1:0:0'] };
    await writtenBy((set) => {
      set.round2.clues[2][3].text = 'Original clue';
      set.displayedKeys = ['round2:2:3'];
    }, before);
    expect(updateDoc).not.toHaveBeenCalled();
    expect(batch.update.mock.calls).toEqual([
      [
        'questionSets/set1',
        {
          'round2.clues.2:3': { text: 'Original clue', answer: 'round2 answer 2:3', doublePortion: false },
          displayedKeys: { remove: ['round1:0:0'] },
          updatedAt: expect.any(Number),
        },
      ],
      ['questionSets/set1', { displayedKeys: { union: ['round2:2:3'] } }],
    ]);
    expect(batch.commit).toHaveBeenCalledOnce();
  });

  it('saves the Last Trumpet by field', async () => {
    const written = await writtenBy((set) => {
      set.lastTrumpet.answer = 'New answer';
    });
    expect(written?.[1]).toEqual({
      'lastTrumpet.answer': 'New answer',
      displayedKeys: { remove: ['lastTrumpet'] },
      updatedAt: expect.any(Number),
    });
  });

  it('writes nothing when nothing changed', async () => {
    expect(await writtenBy(() => undefined)).toBeUndefined();
  });
});

it('marks each displayed clue once and skips empty updates', async () => {
  await markSetCluesDisplayed('set1', [' ']);
  await markSetCluesDisplayed('', ['x']);
  expect(updateDoc).not.toHaveBeenCalled();
  await markSetCluesDisplayed('set1', ['x', 'x', 'y']);
  expect(updateDoc).toHaveBeenCalledWith('questionSets/set1', { displayedKeys: { union: ['x', 'y'] } });
});
