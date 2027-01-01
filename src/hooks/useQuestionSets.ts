'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { reportLostChanges } from '@/lib/lost-changes';
import { SetAutosaver, type SaveStatus } from '@/lib/set-autosaver';
import { createSampleSet, createSet, deleteSet, getSet, listSets, saveSetChanges } from '@/lib/sets-api';
import type { QuestionSet } from '@/lib/types';

export function useQuestionSets(ownerId: string | undefined) {
  const [sets, setSets] = useState<QuestionSet[]>([]);
  const [loading, setLoading] = useState(Boolean(ownerId));

  const refresh = useCallback(async () => {
    if (!ownerId) {
      setSets([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setSets(await listSets(ownerId));
    setLoading(false);
  }, [ownerId]);

  useEffect(() => {
    queueMicrotask(() => {
      void refresh();
    });
  }, [refresh]);

  return {
    sets,
    loading,
    refresh,
    createSet: async () => {
      if (!ownerId) throw new Error('Sign in first.');
      const id = await createSet(ownerId);
      await refresh();
      return id;
    },
    createSampleSet: async () => {
      if (!ownerId) throw new Error('Sign in first.');
      const id = await createSampleSet(ownerId);
      await refresh();
      return id;
    },
    deleteSet: async (id: string) => {
      await deleteSet(id);
      await refresh();
    },
  };
}

/** Saves when the tab is hidden, and warns before it closes with unsaved changes. Returns a function that stops both. */
function saveOnLeave(saver: SetAutosaver): () => void {
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') void saver.flush();
  };
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!saver.hasUnsavedChanges) return;
    void saver.flush();
    event.preventDefault();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('beforeunload', onBeforeUnload);

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('beforeunload', onBeforeUnload);
  };
}

/** Loads a set for editing. Edits made with `updateSet` save automatically. */
export function useQuestionSet(id: string | undefined) {
  const saverRef = useRef<SetAutosaver | null>(null);
  const [setData, setSetData] = useState<QuestionSet | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');

  useEffect(() => {
    let ignore = false;
    let stopSaving = () => {};

    async function load() {
      if (!id) {
        setSetData(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      const nextSet = await getSet(id);
      if (ignore) return;
      if (nextSet) {
        const saver = new SetAutosaver(nextSet, saveSetChanges, setSaveStatus);
        const stopSavingOnLeave = saveOnLeave(saver);
        saverRef.current = saver;
        stopSaving = () => {
          saverRef.current = null;
          // The last save may still be running or retrying, so the warning stays until it ends.
          void saver.close().then((saved) => {
            stopSavingOnLeave();
            if (!saved) reportLostChanges(saver.title);
          });
        };
      }
      setSaveStatus('saved');
      setSetData(nextSet);
      setLoading(false);
    }

    void load();

    return () => {
      ignore = true;
      stopSaving();
    };
  }, [id]);

  const updateSet = useCallback((updater: (set: QuestionSet) => QuestionSet) => {
    if (saverRef.current) setSetData(saverRef.current.update(updater));
  }, []);

  /** Saves now instead of waiting for the timer. Resolves to false if the save failed. */
  const saveNow = useCallback(async () => saverRef.current?.flush() ?? true, []);

  return {
    setData,
    updateSet,
    loading,
    saveStatus,
    saveNow,
  };
}
