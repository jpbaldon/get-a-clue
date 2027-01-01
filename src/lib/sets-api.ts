import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { CATEGORY_COUNT_OPTIONS, LAST_TRUMPET_DISPLAYED_KEY, MAX_CATEGORY_COUNT, ROW_COUNT } from './constants';
import { getFs } from './firebase';
import { newQuestionSetDraft } from './question-set';
import { SAMPLE_SET } from './sample-set';
import {
  cellKey,
  type CategoryCount,
  type Clue,
  type LastTrumpetData,
  type QuestionSet,
  type RoundData,
} from './types';

const COLLECTION = 'questionSets';

function clueKey(cat: number, row: number): string {
  return `${cat}:${row}`;
}

function cluesToDoc(clues: Clue[][]): Record<string, Clue> {
  const out: Record<string, Clue> = {};
  clues.forEach((category, cat) => {
    category.forEach((clue, row) => {
      out[clueKey(cat, row)] = clue;
    });
  });
  return out;
}

function cluesFromDoc(raw: unknown): Clue[][] {
  const map =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, Clue>)
      : {};

  return Array.from({ length: MAX_CATEGORY_COUNT }, (_, cat) =>
    Array.from({ length: ROW_COUNT }, (_, row) => {
      const clue = map[clueKey(cat, row)];
      return {
        text: clue?.text ?? '',
        answer: clue?.answer ?? '',
        doublePortion: Boolean(clue?.doublePortion),
      };
    }),
  );
}

function encodeRound(round: RoundData) {
  return {
    categories: round.categories,
    values: round.values,
    clues: cluesToDoc(round.clues),
  };
}

interface StoredRound {
  categories?: string[];
  values?: number[];
  clues?: unknown;
}

function decodeRound(raw: StoredRound | undefined): RoundData {
  return {
    categories: raw?.categories ?? Array.from({ length: MAX_CATEGORY_COUNT }, () => ''),
    values: raw?.values ?? [],
    clues: cluesFromDoc(raw?.clues),
  };
}

/** Sets saved before the count could be chosen all have six categories. */
function categoryCountFromDoc(raw: unknown): CategoryCount {
  return CATEGORY_COUNT_OPTIONS.find((count) => count === raw) ?? MAX_CATEGORY_COUNT;
}

function displayedKeysFromDoc(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

function toFirestore(set: Omit<QuestionSet, 'id'>) {
  return {
    ownerId: set.ownerId,
    title: set.title,
    updatedAt: set.updatedAt,
    categoryCount: set.categoryCount,
    round1: encodeRound(set.round1),
    round2: encodeRound(set.round2),
    lastTrumpet: set.lastTrumpet,
    displayedKeys: displayedKeysFromDoc(set.displayedKeys),
  };
}

function normalizeSet(id: string, data: Record<string, unknown>): QuestionSet {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    title: String(data.title ?? ''),
    updatedAt: Number(data.updatedAt ?? 0),
    categoryCount: categoryCountFromDoc(data.categoryCount),
    round1: decodeRound(data.round1 as StoredRound | undefined),
    round2: decodeRound(data.round2 as StoredRound | undefined),
    lastTrumpet: {
      category: String((data.lastTrumpet as LastTrumpetData | undefined)?.category ?? ''),
      clue: String((data.lastTrumpet as LastTrumpetData | undefined)?.clue ?? ''),
      answer: String((data.lastTrumpet as LastTrumpetData | undefined)?.answer ?? ''),
    },
    displayedKeys: displayedKeysFromDoc(data.displayedKeys),
  };
}

export async function listSets(ownerId: string): Promise<QuestionSet[]> {
  const snapshot = await getDocs(
    query(collection(getFs(), COLLECTION), where('ownerId', '==', ownerId)),
  );

  return snapshot.docs
    .map((set) => normalizeSet(set.id, set.data() as Record<string, unknown>))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getSet(id: string): Promise<QuestionSet | null> {
  const snapshot = await getDoc(doc(getFs(), COLLECTION, id));
  if (!snapshot.exists()) return null;

  return normalizeSet(snapshot.id, snapshot.data() as Record<string, unknown>);
}

async function addSet(set: Omit<QuestionSet, 'id'>): Promise<string> {
  const created = await addDoc(collection(getFs(), COLLECTION), toFirestore({ ...set, updatedAt: Date.now() }));
  return created.id;
}

/**
 * Saves only what differs between two versions of a set. A live game or another tab may have changed the
 * rest since this one loaded, such as by marking clues as shown.
 */
export async function saveSetChanges(before: QuestionSet, after: QuestionSet): Promise<void> {
  const changes: Record<string, unknown> = {};
  const clearedKeys = new Set(before.displayedKeys.filter((key) => !after.displayedKeys.includes(key)));

  if (after.title !== before.title) changes.title = after.title;
  if (after.categoryCount !== before.categoryCount) changes.categoryCount = after.categoryCount;

  (['round1', 'round2'] as const).forEach((round) => {
    const { categories, clues } = after[round];
    if (categories.some((category, cat) => category !== before[round].categories[cat])) {
      changes[`${round}.categories`] = categories;
    }
    clues.forEach((category, cat) => {
      category.forEach((clue, row) => {
        const old = before[round].clues[cat][row];
        if (clue.text === old.text && clue.answer === old.answer) return;
        changes[`${round}.clues.${clueKey(cat, row)}`] = clue;
        // A game may have marked the old clue as shown after this editor loaded.
        clearedKeys.add(cellKey(round, cat, row));
      });
    });
  });

  (['category', 'clue', 'answer'] as const).forEach((field) => {
    if (after.lastTrumpet[field] === before.lastTrumpet[field]) return;
    changes[`lastTrumpet.${field}`] = after.lastTrumpet[field];
    clearedKeys.add(LAST_TRUMPET_DISPLAYED_KEY);
  });

  // Undoing an edit puts its mark back.
  const restoredKeys = after.displayedKeys.filter((key) => !before.displayedKeys.includes(key));
  restoredKeys.forEach((key) => clearedKeys.delete(key));

  if (clearedKeys.size > 0) changes.displayedKeys = arrayRemove(...clearedKeys);
  if (Object.keys(changes).length === 0 && restoredKeys.length === 0) return;

  const ref = doc(getFs(), COLLECTION, after.id);
  const update = { ...changes, updatedAt: Date.now() };
  if (restoredKeys.length === 0) {
    await updateDoc(ref, update);
    return;
  }

  // One update cannot both add to and remove from the same list.
  await writeBatch(getFs())
    .update(ref, update)
    .update(ref, { displayedKeys: arrayUnion(...restoredKeys) })
    .commit();
}

export async function deleteSet(id: string): Promise<void> {
  await deleteDoc(doc(getFs(), COLLECTION, id));
}

export async function createSet(ownerId: string): Promise<string> {
  return addSet(newQuestionSetDraft(ownerId));
}

export async function createSampleSet(ownerId: string): Promise<string> {
  return addSet({
    ...SAMPLE_SET,
    ownerId,
    displayedKeys: [],
  });
}

export async function markSetCluesDisplayed(setId: string, keys: string[]): Promise<void> {
  const unique = [...new Set(keys.filter((key) => key.trim()))];
  if (!setId || unique.length === 0) return;

  await updateDoc(doc(getFs(), COLLECTION, setId), {
    displayedKeys: arrayUnion(...unique),
  });
}
