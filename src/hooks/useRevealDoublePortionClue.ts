'use client';

import { useEffect } from 'react';

import { isPlacedWager, revealDoublePortionClue } from '@/lib/game';
import type { Phase, PublicClue } from '@/lib/types';

export function useRevealDoublePortionClue(
  code: string,
  hostId: string,
  phase: Phase | undefined,
  wager: number | null | undefined,
  clue: PublicClue | null | undefined,
): void {
  const needsReveal =
    phase === 'doublePortion' && isPlacedWager(wager) && Boolean(clue?.doublePortion) && !clue?.text;

  useEffect(() => {
    if (!needsReveal) return undefined;
    void revealDoublePortionClue(code, hostId);
    return undefined;
  }, [code, hostId, needsReveal]);
}
