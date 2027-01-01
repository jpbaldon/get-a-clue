import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { completeSet } from '@/test/fixtures';

import { getLostChanges } from './lost-changes';
import { AUTOSAVE_CLOSE_RETRIES, AUTOSAVE_RETRY_MS, SetAutosaver, type SaveStatus } from './set-autosaver';
import type { QuestionSet } from './types';
import { finishSaving, forgetUnsavedSet, saveUnsavedSet, takeUnsavedSet } from './unsaved-sets';

const { id } = completeSet();
const write = vi.fn<(before: QuestionSet, after: QuestionSet) => Promise<void>>();
const onStatus = vi.fn<(status: SaveStatus) => void>();
let saver: SetAutosaver;

const type = (title: string) => saver.update((set) => ({ ...set, title }));
const giveUp = () => vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS * AUTOSAVE_CLOSE_RETRIES);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  write.mockRejectedValue(new Error('offline'));
  saver = new SetAutosaver(completeSet(), write, vi.fn());
  type('A');
});
afterEach(() => {
  forgetUnsavedSet(id);
  vi.useRealTimers();
});

it('forgets a set once its edits are saved', async () => {
  write.mockResolvedValue(undefined);
  await finishSaving(saver);
  expect(takeUnsavedSet(id)).toBeUndefined();
  expect(getLostChanges()).toEqual([]);
});

it('hands over the edits when reopened during retries, without reporting them lost', async () => {
  const finished = finishSaving(saver);
  await vi.advanceTimersByTimeAsync(0);
  const reopened = takeUnsavedSet(id);
  expect(reopened).toBe(saver);
  expect(reopened?.set.title).toBe('A');

  reopened?.reopen(onStatus);
  await giveUp();
  await finished;
  expect(onStatus).toHaveBeenLastCalledWith('error');
  expect(getLostChanges()).toEqual([]);

  write.mockResolvedValue(undefined);
  await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS);
  expect(onStatus).toHaveBeenLastCalledWith('saved');
});

it('keeps retrying in full after being reopened and closed again', async () => {
  void finishSaving(saver);
  await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS * (AUTOSAVE_CLOSE_RETRIES - 1));
  takeUnsavedSet(id)?.reopen(onStatus);
  void finishSaving(saver);
  await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS * 2);
  expect(getLostChanges()).toEqual([]);
  await giveUp();
  expect(getLostChanges()).toEqual([{ id, title: 'A' }]);
});

it('keeps the edits after giving up, and saves them when reopened', async () => {
  void finishSaving(saver);
  await giveUp();
  expect(getLostChanges()).toEqual([{ id, title: 'A' }]);

  write.mockResolvedValue(undefined);
  takeUnsavedSet(id)?.reopen(onStatus);
  expect(getLostChanges()).toEqual([]);
  await vi.advanceTimersByTimeAsync(0);
  expect(onStatus).toHaveBeenLastCalledWith('saved');
  expect(saver.hasUnsavedChanges).toBe(false);
});

it('saves leftover edits on request, and says when it cannot', async () => {
  expect(await saveUnsavedSet('another-set')).toBe(true);

  void finishSaving(saver);
  await giveUp();
  expect(await saveUnsavedSet(id)).toBe(false);
  write.mockResolvedValue(undefined);
  expect(await saveUnsavedSet(id)).toBe(true);
  expect(getLostChanges()).toEqual([]);
  expect(takeUnsavedSet(id)).toBeUndefined();
});

it('does not report lost changes for a set that was deleted', async () => {
  void finishSaving(saver);
  forgetUnsavedSet(id);
  await giveUp();
  expect(getLostChanges()).toEqual([]);
});
