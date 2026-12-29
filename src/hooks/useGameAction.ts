'use client';

import { useCallback, useRef, useState } from 'react';

/** A second tap this soon after the first is treated as a slip, even if the first has already finished. */
export const MIN_LOCK_MS = 500;
/** After this long the buttons unlock again, so a lost connection cannot leave anyone stuck. */
export const SLOW_ACTION_MS = 8000;
export const SLOW_ACTION_MESSAGE = 'Still waiting for the game to update. Check your connection.';

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Runs the action and returns its error message, or an empty string if it worked. */
async function errorFrom(action: () => Promise<void>): Promise<string> {
  try {
    await action();
    return '';
  } catch (err) {
    return err instanceof Error ? err.message : 'Something went wrong.';
  }
}

interface GameActions {
  /** An action is running, or has only just run. */
  pending: boolean;
  error: string;
  clearError: () => void;
  /** Runs one action at a time. Calls made while one is running are dropped. */
  run: (action: () => Promise<void>) => Promise<void>;
  /** Runs an action without the lock. For buzzing, and for settings, where no quick change may be dropped. */
  save: (action: () => Promise<void>) => Promise<void>;
}

/** An error is cleared when `errorScope` changes, so that it cannot outlive what it was about, such as a clue. */
export function useGameAction(errorScope = ''): GameActions {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [lastScope, setLastScope] = useState(errorScope);
  if (lastScope !== errorScope) {
    setLastScope(errorScope);
    setError('');
  }

  const run = useCallback(async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');

    const finished = errorFrom(action);
    const slow = wait(SLOW_ACTION_MS).then(() => SLOW_ACTION_MESSAGE);
    const [message] = await Promise.all([Promise.race([finished, slow]), wait(MIN_LOCK_MS)]);
    busy.current = false;
    setPending(false);
    setError(message);

    if (message === SLOW_ACTION_MESSAGE) {
      const late = await finished;
      // A late failure always shows. A late success only clears the warning, not another action's error.
      setError((current) => late || (current === SLOW_ACTION_MESSAGE ? '' : current));
    }
  }, []);

  const save = useCallback(async (action: () => Promise<void>) => {
    setError('');
    setError(await errorFrom(action));
  }, []);

  const clearError = useCallback(() => setError(''), []);

  return { pending, error, clearError, run, save };
}
