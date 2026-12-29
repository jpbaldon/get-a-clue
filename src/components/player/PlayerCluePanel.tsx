import type { ReactNode } from 'react';

import { DOUBLE_PORTION } from '@/lib/constants';
import { formatMoney } from '@/lib/game';
import type { PublicClue } from '@/lib/types';

interface PlayerCluePanelProps {
  clue: PublicClue;
  category: string;
  /** Set once the host has shown the answer to everyone. */
  revealedAnswer: string;
  /** Shown in place of the clue while it is still hidden. */
  hiddenMessage: string;
  /** The Double Portion wager. */
  children?: ReactNode;
}

export function PlayerCluePanel({ clue, category, revealedAnswer, hiddenMessage, children }: PlayerCluePanelProps) {
  return (
    <section className="rounded-2xl border border-gold/30 bg-blue-950 p-4 text-center lg:p-8">
      <p className="mb-3 font-bold uppercase text-gold">
        {category ? `${category} · ` : ''}
        {clue.doublePortion ? DOUBLE_PORTION : formatMoney(clue.value, '')}
      </p>
      {hiddenMessage ? (
        <p className="text-lg text-cream/80">{hiddenMessage}</p>
      ) : (
        <h2 className="text-xl font-bold leading-snug wrap-anywhere lg:text-4xl">{clue.text}</h2>
      )}
      {revealedAnswer ? (
        <p className="mt-4 text-3xl font-black text-gold wrap-anywhere">{revealedAnswer}</p>
      ) : null}
      {children}
    </section>
  );
}
