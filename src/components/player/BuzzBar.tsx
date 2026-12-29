import type { ReactNode } from 'react';

import { BuzzButton } from '../BuzzButton';

interface BuzzBarProps {
  code: string;
  uid: string;
  clueKey: string;
  live: boolean;
  lockedOut: boolean;
  cooldownSeconds?: number;
  /** Extra wait for a top player, or 0. */
  handicapMs: number;
  /** Why the player cannot buzz right now, if there is a reason. */
  status: ReactNode;
  onBuzz: () => void;
}

/** The buzzer comes last, so nothing above it can move it while players are tapping. */
export function BuzzBar({ handicapMs, status, lockedOut, ...buzzer }: BuzzBarProps) {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-2">
      {handicapMs > 0 && !lockedOut ? (
        <p className="text-center text-sm text-cream/80">
          You&apos;re on a roll! Your buzzer turns gold {handicapMs / 1000} s later on this clue.
        </p>
      ) : null}
      {/* Keeps its height when empty, so the bar does not jump over the page behind it. */}
      <div role="status" className="min-h-7 text-center text-xl font-black leading-7 text-gold">
        {status}
      </div>
      <BuzzButton {...buzzer} lockedOut={lockedOut} />
    </div>
  );
}
