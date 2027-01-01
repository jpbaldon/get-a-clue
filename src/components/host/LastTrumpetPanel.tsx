import { LAST_TRUMPET } from '@/lib/constants';
import { formatMoney, lastTrumpetCategoryText, lastTrumpetClueText } from '@/lib/game';
import type { GameState, LastTrumpetData, Team } from '@/lib/types';

function Answer({ children }: { children: string }) {
  return (
    <div className="rounded-xl bg-black/30 p-3 text-center">
      <p className="text-xs font-bold uppercase tracking-wide text-cream/60">Correct answer</p>
      <p className="text-3xl font-black leading-tight text-gold wrap-anywhere lg:text-5xl">{children}</p>
    </div>
  );
}

interface LastTrumpetPanelProps {
  game: GameState;
  /** From the saved set. Used only where the room has no copy of its own. */
  lastTrumpet: LastTrumpetData;
  /** The teams that are playing The Last Trumpet. */
  teams: [string, Team][];
}

export function LastTrumpetPanel({ game, lastTrumpet, teams }: LastTrumpetPanelProps) {
  const { phase } = game.meta;
  const answer = game.hostOnly?.answers.lastTrumpet || lastTrumpet.answer;
  const entry = game.public.revealQueue?.[game.public.revealIndex ?? 0];

  if (phase === 'lastTrumpetReveal') {
    return (
      <section className="space-y-4 rounded-2xl border border-gold/30 bg-blue-950 p-4 lg:p-8">
        <Answer>{answer}</Answer>
        {entry ? (
          <div className="text-center">
            <p className="text-xl font-black" style={{ color: game.teams[entry.teamId]?.color }}>
              {game.teams[entry.teamId]?.name}
            </p>
            <p className="my-1 text-2xl font-black wrap-anywhere lg:text-4xl">{entry.answer || '(blank)'}</p>
            <p className="text-cream/80">Wager: {formatMoney(entry.wager, '$0')}</p>
          </div>
        ) : (
          <p className="text-center">There are no answers to judge.</p>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-gold/30 bg-blue-950 p-4 lg:p-8">
      <div className="text-center">
        <p className="mb-2 font-bold uppercase text-gold">
          {LAST_TRUMPET} · {lastTrumpetCategoryText(game, lastTrumpet.category)}
        </p>
        <h2 className="text-xl font-bold leading-snug lg:text-3xl">{lastTrumpetClueText(game, lastTrumpet.clue)}</h2>
      </div>
      <Answer>{answer}</Answer>
      {phase === 'lastTrumpetWager' ? (
        <p className="text-sm text-cream/80">
          Contestants see the category only. Lock wagers to reveal the clue on the board.
        </p>
      ) : null}
      <ul className="space-y-1">
        {teams.map(([teamId, team]) => {
          const submit = game.lastTrumpet?.[teamId];
          const wager = formatMoney(submit?.wager, '$0');
          const status =
            phase === 'lastTrumpetWager'
              ? submit?.wagerBy
                ? `wager ${wager}`
                : 'waiting for wager'
              : submit?.answerBy
                ? `${wager} · answer in`
                : `${wager} · waiting for answer`;
          return (
            <li key={teamId}>
              <span className="font-bold" style={{ color: team.color }}>
                {team.name}
              </span>
              : {status}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
