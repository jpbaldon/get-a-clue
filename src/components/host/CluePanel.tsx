import { DOUBLE_PORTION } from '@/lib/constants';
import { formatMoney } from '@/lib/game';
import type { PublicClue } from '@/lib/types';

interface CluePanelProps {
  clue: PublicClue;
  category: string;
  /** The Double Portion wager is not in yet. The host must not see the clue or answer before it is. */
  awaitingWager: boolean;
  /** Set when the player who has to wager is offline. */
  offlineWagerer: string;
  clueText: string;
  answer: string;
}

export function CluePanel({ clue, category, awaitingWager, offlineWagerer, clueText, answer }: CluePanelProps) {
  return (
    <section className="rounded-2xl border border-gold/30 bg-blue-950 p-4 text-center lg:p-8">
      <p className="mb-3 font-bold uppercase text-gold">
        {category ? `${category} · ` : ''}
        {clue.doublePortion ? DOUBLE_PORTION : formatMoney(clue.value, '')}
      </p>
      {awaitingWager ? (
        <>
          <h2 className="mb-3 text-3xl font-black">Waiting for wager</h2>
          <p className="text-sm text-cream/80">The clue stays hidden until the wager locks.</p>
          {offlineWagerer ? (
            <p className="mt-3 text-sm font-bold text-gold">
              {offlineWagerer} is offline. If they are not coming back, remove them under Offline contestants to pass
              control to someone else.
            </p>
          ) : null}
        </>
      ) : (
        <>
          <h2 className="mb-4 text-xl font-bold leading-snug lg:text-3xl">{clueText}</h2>
          <div className="rounded-xl bg-black/30 p-3 lg:p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-cream/60">Answer</p>
            <p className="text-3xl font-black leading-tight text-gold wrap-anywhere lg:text-5xl">{answer}</p>
          </div>
        </>
      )}
    </section>
  );
}
