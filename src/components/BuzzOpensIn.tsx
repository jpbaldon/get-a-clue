'use client';

import { useWholeSecondsRemaining } from '@/hooks/useWholeSecondsRemaining';
import type { Phase } from '@/lib/types';

const WAIT_FOR_GOLD = 'Wait for gold...';

interface BuzzOpensInProps {
  phase?: Phase;
  buzzOpensAt?: number | null;
  /** Buzzing is open, but this player's own buzzer is not live yet. */
  extraWait?: boolean;
  className?: string;
}

export function BuzzOpensIn({ phase, buzzOpensAt, extraWait = false, className = '' }: BuzzOpensInProps) {
  const remaining = useWholeSecondsRemaining(phase === 'clue' ? buzzOpensAt : null);
  if (extraWait) return <p className={className}>{WAIT_FOR_GOLD}</p>;
  if (phase !== 'clue' || !buzzOpensAt || remaining === null) return null;

  // The buzzer goes live a moment after the countdown ends, and tapping before then is penalized.
  return <p className={className}>{remaining > 0 ? `Buzzing in ${remaining}` : WAIT_FOR_GOLD}</p>;
}
