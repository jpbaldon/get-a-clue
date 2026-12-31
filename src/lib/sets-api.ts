import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

import { CATEGORY_COUNT_OPTIONS, MAX_CATEGORY_COUNT, ROW_COUNT } from './constants';
import { getFs } from './firebase';
import { newQuestionSetDraft } from './question-set';
import { SAMPLE_SET } from './sample-set';
import type { CategoryCount, Clue, LastTrumpetData, QuestionSet, RoundData } from './types';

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

export async function saveSet(set: { id?: string } & Omit<QuestionSet, 'id'>): Promise<string> {
  const { id, ...data } = {
    ...set,
    updatedAt: Date.now(),
  };
  const payload = toFirestore(data);

  if (id) {
    await setDoc(doc(getFs(), COLLECTION, id), payload);
    return id;
  }

  const created = await addDoc(collection(getFs(), COLLECTION), payload);
  return created.id;
}

export async function deleteSet(id: string): Promise<void> {
  await deleteDoc(doc(getFs(), COLLECTION, id));
}

export async function createSet(ownerId: string): Promise<string> {
  return saveSet(newQuestionSetDraft(ownerId));
}

export async function createSampleSet(ownerId: string): Promise<string> {
  return saveSet({
    ...SAMPLE_SET,
    ownerId,
    updatedAt: Date.now(),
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
