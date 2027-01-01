import { FirebaseError } from 'firebase/app';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { completeSet } from '@/test/fixtures';

import {
  AUTOSAVE_CLOSE_RETRIES,
  AUTOSAVE_IDLE_MS,
  AUTOSAVE_MAX_WAIT_MS,
  AUTOSAVE_RETRY_MS,
  AUTOSAVE_SLOW_MS,
  SetAutosaver,
  type SaveStatus,
} from './set-autosaver';
import type { QuestionSet } from './types';

const write = vi.fn<(before: QuestionSet, after: QuestionSet) => Promise<void>>();
const onStatus = vi.fn<(status: SaveStatus) => void>();
let saver: SetAutosaver;

const type = (title: string) => saver.update((set) => ({ ...set, title }));
/** The title before and after, for each save so far. */
const saves = () => write.mock.calls.map(([before, after]) => [before.title, after.title]);

/** Makes the next save wait until the returned function is called. */
function holdNextSave(): () => void {
  let release = () => {};
  write.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
  return () => release();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  write.mockResolvedValue(undefined);
  saver = new SetAutosaver(completeSet(), write, onStatus);
});
afterEach(() => vi.useRealTimers());

it('saves once, after typing stops', async () => {
  type('A');
  await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS - 1);
  type('AB');
  await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS - 1);
  expect(write).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(saves()).toEqual([['Test Set', 'AB']]);
  expect(onStatus).toHaveBeenLastCalledWith('saved');
  expect(saver.hasUnsavedChanges).toBe(false);
});

it('still saves regularly while typing never stops', async () => {
  for (let ms = 0; ms <= AUTOSAVE_MAX_WAIT_MS; ms += 1000) {
    type(`Title ${ms}`);
    await vi.advanceTimersByTimeAsync(1000);
  }
  expect(write).toHaveBeenCalledTimes(1);
});

it('saves edits made during a save afterwards, starting from what was saved', async () => {
  const release = holdNextSave();
  type('A');
  await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
  type('AB');
  await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
  expect(write).toHaveBeenCalledTimes(1);
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(saves()).toEqual([['Test Set', 'A'], ['A', 'AB']]);
});

it('flushes everything at once, even during a save', async () => {
  const release = holdNextSave();
  type('A');
  void saver.flush();
  type('AB');
  const flushed = saver.flush();
  release();
  expect(await flushed).toBe(true);
  expect(saves()).toEqual([['Test Set', 'A'], ['A', 'AB']]);
});

it('reports a failed save and retries the same changes', async () => {
  write.mockRejectedValueOnce(new Error('denied'));
  type('A');
  expect(await saver.flush()).toBe(false);
  expect(onStatus).toHaveBeenLastCalledWith('error');
  expect(saver.hasUnsavedChanges).toBe(true);
  await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS);
  expect(saves()).toEqual([['Test Set', 'A'], ['Test Set', 'A']]);
  expect(onStatus).toHaveBeenLastCalledWith('saved');
});

it.each(['permission-denied', 'not-found'])('stops retrying after %s, until the host edits or saves', async (code) => {
  write.mockRejectedValue(new FirebaseError(code, 'refused'));
  type('A');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(write).toHaveBeenCalledTimes(1);
  expect(onStatus).toHaveBeenLastCalledWith('blocked');

  type('AB');
  expect(onStatus).toHaveBeenLastCalledWith('blocked');
  await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
  expect(write).toHaveBeenCalledTimes(2);
  expect(onStatus).toHaveBeenLastCalledWith('blocked');

  write.mockResolvedValue(undefined);
  expect(await saver.flush()).toBe(true);
  expect(saves().at(-1)).toEqual(['Test Set', 'AB']);
  expect(onStatus).toHaveBeenLastCalledWith('saved');
});

it('gives up at once after closing if the save is refused', async () => {
  write.mockRejectedValue(new FirebaseError('permission-denied', 'refused'));
  type('A');
  expect(await saver.close()).toBe(false);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(write).toHaveBeenCalledTimes(1);
});

it('reports a save that is taking too long', async () => {
  const release = holdNextSave();
  type('A');
  void saver.flush();
  await vi.advanceTimersByTimeAsync(AUTOSAVE_SLOW_MS);
  expect(onStatus).toHaveBeenLastCalledWith('slow');
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(onStatus).toHaveBeenLastCalledWith('saved');
});

it('retries after closing, without reporting status', async () => {
  write.mockRejectedValueOnce(new Error('offline'));
  type('A');
  const closed = saver.close();
  await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS);
  expect(await closed).toBe(true);
  expect(saves()).toEqual([['Test Set', 'A'], ['Test Set', 'A']]);
  expect(onStatus).toHaveBeenLastCalledWith('unsaved');
});

it('gives up some time after closing if every save fails', async () => {
  write.mockRejectedValue(new Error('denied'));
  type('A');
  const closed = saver.close();
  await vi.advanceTimersByTimeAsync(AUTOSAVE_RETRY_MS * AUTOSAVE_CLOSE_RETRIES);
  expect(await closed).toBe(false);
  expect(saver.hasUnsavedChanges).toBe(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(write).toHaveBeenCalledTimes(1 + AUTOSAVE_CLOSE_RETRIES);
});

it('saves newer edits straight away when closed during a save that fails', async () => {
  let fail = () => {};
  write.mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(new Error('offline')))));
  type('A');
  void saver.flush();
  type('AB');
  const closed = saver.close();
  fail();
  expect(await closed).toBe(true);
  expect(saves()).toEqual([['Test Set', 'A'], ['Test Set', 'AB']]);
});
