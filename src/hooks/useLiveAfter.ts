'use client';

import { useEffect, useState } from 'react';

/** True once `live` has stayed true for `delayMs`. Starts over each time `live` turns false. */
export function useLiveAfter(live: boolean, delayMs: number): boolean {
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    if (!live || delayMs <= 0) return undefined;

    const timer = window.setTimeout(() => setWaited(true), delayMs);
    return () => {
      window.clearTimeout(timer);
      setWaited(false);
    };
  }, [live, delayMs]);

  return live && (delayMs <= 0 || waited);
}
