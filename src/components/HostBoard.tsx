'use client';

import { useOpenBuzzingWhenDue } from '@/hooks/useOpenBuzzingWhenDue';
import { useRevealDoublePortionClue } from '@/hooks/useRevealDoublePortionClue';
import { DOUBLE_PORTION, LAST_TRUMPET, ROUND1_LABEL, ROUND2_LABEL } from '@/lib/constants';
import {
  clueCategory,
  dismissRevealedClue,
  doublePortionClueHidden,
  formatMoney,
  isLastTrumpetPhase,
  openCell,
  wrongAnswerLoss,
  type BoardGameView,
} from '@/lib/game';
import type { RoundId } from '@/lib/types';

import { Board } from './Board';
import { BoardLobby } from './BoardLobby';
import { BuzzOpensIn } from './BuzzOpensIn';
import { Scoreboard } from './Scoreboard';

interface HostBoardProps {
  code: string;
  hostId: string;
  game: BoardGameView;
}

export function HostBoard({ code, hostId, game }: HostBoardProps) {
  const round = game.meta?.round ?? 'round1';
  const categories = round === 'round1' ? game.public?.round1Categories : game.public?.round2Categories;
  const values = round === 'round1' ? game.public?.round1Values : game.public?.round2Values;
  const clue = game.public?.currentClue;
  const phase = game.meta?.phase ?? 'lobby';
  const buzz = game.public?.buzz;
  const answeringFromBuzz = Boolean(buzz) && (phase === 'answering' || phase === 'buzzOpen');
  const answeringPlayerId = answeringFromBuzz ? buzz?.playerId : '';
  const answeringTeamId = answeringFromBuzz ? buzz?.teamId : '';
  const answeringPlayer = answeringPlayerId ? game.players[answeringPlayerId] : undefined;
  const answeringTeam = answeringTeamId ? game.teams[answeringTeamId] : undefined;
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const joinUrl = origin ? `${origin}/play/${code}` : '';

  useOpenBuzzingWhenDue(code, hostId, phase, game.public?.buzzOpensAt);
  useRevealDoublePortionClue(code, hostId, phase, game.public?.doublePortionWager, clue);
  const awaitingDoublePortionWager = phase === 'doublePortion' && doublePortionClueHidden(clue);
  const category = clueCategory(game.public, clue);

  const cellOpened = (nextRound: RoundId, cat: number, row: number) => {
    void openCell(code, hostId, nextRound, cat, row);
  };

  return (
    <div className="flex h-dvh min-h-0 flex-col gap-2 overflow-hidden bg-navy p-3 text-cream">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <p className="text-2xl font-black text-gold">
          {phase === 'lobby'
            ? 'Lobby'
            : isLastTrumpetPhase(phase) || phase === 'ended'
              ? LAST_TRUMPET
              : round === 'round1'
                ? ROUND1_LABEL
                : ROUND2_LABEL}
        </p>
        {phase === 'lobby' ? (
          <p className="text-sm text-cream/70">Share this screen</p>
        ) : (
          <p className="text-sm text-cream/70">
            Control: {game.players[game.public?.controlPlayerId ?? '']?.name ?? '—'}
          </p>
        )}
      </div>
      {phase === 'lobby' ? <BoardLobby game={game} joinUrl={joinUrl} /> : null}

      {phase !== 'lobby' ? (
        <Scoreboard
          compact
          teams={game.teams}
          players={game.players}
          controlPlayerId={game.public?.controlPlayerId}
        />
      ) : null}

      {phase === 'board' && categories?.length && values?.length ? (
        <Board
          fill
          round={round}
          categories={categories}
          values={values}
          used={game.public?.used}
          phase={phase}
          onOpen={cellOpened}
        />
      ) : null}

      {clue && phase !== 'board' && !isLastTrumpetPhase(phase) && phase !== 'ended' ? (
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border border-gold/30 bg-blue-950 p-6 text-center">
          <p className="mb-3 text-3xl font-black uppercase tracking-widest text-gold">
            {clue.doublePortion ? DOUBLE_PORTION : formatMoney(clue.value, '')}
          </p>
          {category ? <p className="mb-3 text-xl text-gold">{category}</p> : null}
          {awaitingDoublePortionWager ? (
            <h2 className="max-w-5xl text-[clamp(1.5rem,4.5vw,4rem)] font-black leading-tight">
              Write your wager
            </h2>
          ) : (
            <h2 className="max-w-5xl text-[clamp(1.5rem,4.5vw,4rem)] font-black leading-tight">{clue.text}</h2>
          )}
          {phase === 'answerRevealed' ? (
            <p className="mt-6 max-w-5xl text-[clamp(1.5rem,4vw,3.5rem)] font-black leading-tight text-gold">
              {game.public?.revealedAnswer || ''}
            </p>
          ) : null}
          <BuzzOpensIn
            phase={phase}
            buzzOpensAt={game.public?.buzzOpensAt}
            className="mt-6 shrink-0 text-[clamp(1.25rem,3vw,2.5rem)] font-black leading-tight text-gold"
          />
          {answeringFromBuzz ? (
            <p
              className="mt-6 shrink-0 text-[clamp(1.25rem,3vw,2.5rem)] font-black leading-tight"
              style={answeringTeam?.color ? { color: answeringTeam.color } : undefined}
            >
              {answeringPlayer?.name ?? 'A contestant'} is answering
              {answeringTeam?.name ? ` for ${answeringTeam.name}` : ''}
            </p>
          ) : null}
          {answeringFromBuzz && game.meta?.slowBuzzDiscount && game.public ? (
            <p className="mt-2 shrink-0 text-[clamp(1rem,2vw,1.75rem)] font-bold leading-tight text-cream/80">
              A wrong answer will cost this team{' '}
              {formatMoney(wrongAnswerLoss({ meta: game.meta, public: game.public, teams: game.teams }))}
            </p>
          ) : null}
          {phase === 'answerRevealed' ? (
            <button
              type="button"
              onClick={() => void dismissRevealedClue(code, hostId)}
              className="mt-8 rounded-xl border border-gold bg-gold px-8 py-3 text-2xl font-black text-navy"
            >
              Continue
            </button>
          ) : null}
        </section>
      ) : null}

      {phase === 'lastTrumpetWager' ? (
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border border-gold/30 bg-blue-950 p-6 text-center">
          <p className="mb-2 text-xl text-gold">{game.public?.lastTrumpetCategory}</p>
          <h2 className="max-w-5xl text-[clamp(1.5rem,4.5vw,4rem)] font-black leading-tight">
            Write your wager
          </h2>
        </section>
      ) : null}

      {phase === 'lastTrumpetAnswer' ? (
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border border-gold/30 bg-blue-950 p-6 text-center">
          <p className="mb-2 text-xl text-gold">{game.public?.lastTrumpetCategory}</p>
          <h2 className="max-w-5xl text-[clamp(1.5rem,4.5vw,4rem)] font-black leading-tight">
            {game.public?.lastTrumpetClue}
          </h2>
        </section>
      ) : null}

      {phase === 'lastTrumpetReveal' ? (
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border border-gold/30 bg-blue-950 p-6 text-center">
          <h2 className="mb-4 text-4xl font-black text-gold">{LAST_TRUMPET} reveal</h2>
          {game.public?.revealQueue?.[game.public.revealIndex] ? (
            <div className="space-y-3 text-2xl">
              <p>{game.teams[game.public.revealQueue[game.public.revealIndex].teamId]?.name}</p>
              <p>Wager: {formatMoney(game.public.revealQueue[game.public.revealIndex].wager, '$0')}</p>
              <p>Answer: {game.public.revealQueue[game.public.revealIndex].answer || '(blank)'}</p>
            </div>
          ) : (
            <p>All teams have been judged.</p>
          )}
        </section>
      ) : null}

      {phase === 'ended' ? (
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border border-gold/30 bg-blue-950 p-6 text-center">
          <h2 className="text-5xl font-black text-gold">Game complete</h2>
        </section>
      ) : null}
    </div>
  );
}
