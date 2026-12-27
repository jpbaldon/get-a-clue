'use client';

import { useEffect, useState } from 'react';

import { useOpenBuzzingWhenDue } from '@/hooks/useOpenBuzzingWhenDue';
import { useRevealDoublePortionClue } from '@/hooks/useRevealDoublePortionClue';
import { CATEGORY_COUNT, DOUBLE_PORTION, LAST_TRUMPET, ROW_COUNT } from '@/lib/constants';
import {
  acknowledgeBuzz,
  anotherRound,
  canStartLastTrumpet,
  clueCategory,
  dismissRevealedClue,
  endGame,
  formatMoney,
  isPlacedWager,
  judgeBuzz,
  judgeDoublePortion,
  judgeLastTrumpet,
  kickGhost,
  lockLastTrumpetAnswers,
  lockLastTrumpetWagers,
  openBuzzing,
  openCell,
  playAgain,
  revealSkip,
  setBuzzCooldownSeconds,
  setBuzzHandicapMaxSeconds,
  setBuzzOnDelay,
  setBuzzOnReveal,
  setSlowBuzzDiscount,
  startLastTrumpet,
  undoLast,
  wrongAnswerCost,
} from '@/lib/game';
import type { GameState, QuestionSet, RoundId } from '@/lib/types';

import { Board } from './Board';
import { BuzzOpensIn } from './BuzzOpensIn';
import { BuzzRevealSettings } from './BuzzRevealSettings';
import { Scoreboard } from './Scoreboard';
import { Button } from './ui';

interface HostControlProps {
  code: string;
  hostId: string;
  game: GameState;
  setData: QuestionSet;
}

export function HostControl({ code, hostId, game, setData }: HostControlProps) {
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmLastTrumpet, setConfirmLastTrumpet] = useState(false);
  const [kickError, setKickError] = useState('');
  const clue = game.public.currentClue;
  const buzz = game.public.buzz;
  const awaitingDoublePortionWager =
    game.meta.phase === 'doublePortion' && !isPlacedWager(game.public.doublePortionWager);
  const answer = clue && !awaitingDoublePortionWager
    ? game.hostOnly?.answers[clue.round][clue.cat][clue.row]
    : '';
  const hostClueText = clue && !awaitingDoublePortionWager
    ? game.hostOnly?.clues?.[clue.round]?.[clue.cat]?.[clue.row]
      || setData[clue.round].clues[clue.cat][clue.row]?.text
      || clue.text
    : '';
  const category = clueCategory(game.public, clue);
  const doublePortionReady = isPlacedWager(game.public.doublePortionWager) && Boolean(clue?.text);
  const revealed = game.meta.phase === 'answerRevealed';
  const activeTeamIds = Object.entries(game.teams).filter(([, team]) => team && Object.keys(team.memberUids ?? {}).length > 0);
  const everyTeamGuessed = activeTeamIds.every(([teamId]) => game.public.guessed?.[teamId]);
  const round = game.meta.round;
  const categories = round === 'round1' ? game.public.round1Categories : game.public.round2Categories;
  const values = round === 'round1' ? game.public.round1Values : game.public.round2Values;
  const usedCount = Object.values(game.public.used ?? {}).filter(Boolean).length;
  const unusedCount = CATEGORY_COUNT * ROW_COUNT * 2 - usedCount;
  const offlinePlayers = Object.entries(game.players ?? {}).filter(([, player]) => player && !player.connected);

  useEffect(() => {
    if (game.meta.phase === 'buzzOpen' && buzz) {
      void acknowledgeBuzz(code, hostId);
    }
  }, [buzz, code, game.meta.phase, hostId]);

  useOpenBuzzingWhenDue(code, hostId, game.meta.phase, game.public.buzzOpensAt);
  useRevealDoublePortionClue(
    code,
    hostId,
    game.meta.phase,
    game.public.doublePortionWager,
    clue,
  );

  const cellOpened = (nextRound: RoundId, cat: number, row: number) => {
    void openCell(code, hostId, nextRound, cat, row, setData);
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-cream/70">
        Host controls. Keep this screen private until you reveal an answer. Share the board, not this one.
      </p>
      <section className="rounded-2xl border border-cream/15 bg-white/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm uppercase tracking-wide text-cream/60">Control</p>
            <p className="text-xl font-black text-gold">
              {game.players[game.public.controlPlayerId]?.name ?? 'No controller'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <BuzzRevealSettings
              mode={game.meta.mode}
              buzzOnReveal={Boolean(game.meta.buzzOnReveal)}
              buzzOnDelay={Boolean(game.meta.buzzOnDelay)}
              delaySeconds={game.meta.buzzDelaySeconds}
              cooldownSeconds={game.meta.buzzCooldownSeconds}
              handicapMaxSeconds={game.meta.buzzHandicapMaxSeconds}
              slowBuzzDiscount={Boolean(game.meta.slowBuzzDiscount)}
              onBuzzOnReveal={(enabled) => void setBuzzOnReveal(code, hostId, enabled)}
              onBuzzOnDelay={(enabled, seconds) => void setBuzzOnDelay(code, hostId, enabled, seconds)}
              onBuzzCooldown={(seconds) => void setBuzzCooldownSeconds(code, hostId, seconds)}
              onBuzzHandicapMax={(seconds) => void setBuzzHandicapMaxSeconds(code, hostId, seconds)}
              onSlowBuzzDiscount={(enabled) => void setSlowBuzzDiscount(code, hostId, enabled)}
            />
            <Button variant="secondary" disabled={!game.undo} onClick={() => void undoLast(code, hostId)}>
              Undo
            </Button>
            {canStartLastTrumpet(game.meta.phase) ? (
              <Button variant="secondary" onClick={() => setConfirmLastTrumpet(true)}>
                Start {LAST_TRUMPET}
              </Button>
            ) : null}
            <Button variant="danger" onClick={() => setConfirmEnd(true)}>
              End game
            </Button>
          </div>
        </div>
      </section>

      {game.meta.phase === 'board' && categories?.length && values?.length ? (
        <Board
          round={round}
          categories={categories}
          values={values}
          used={game.public.used}
          phase={game.meta.phase}
          onOpen={cellOpened}
        />
      ) : null}

      {clue ? (
        <section className="rounded-2xl border border-gold/30 bg-blue-950 p-6 text-center">
          <p className="mb-2 text-sm font-bold uppercase text-gold">
            {clue.doublePortion ? DOUBLE_PORTION : formatMoney(clue.value, '')}
          </p>
          {category ? <p className="mb-2 text-lg text-gold">{category}</p> : null}
          {awaitingDoublePortionWager ? (
            <>
              <h2 className="mb-5 text-4xl font-black">Waiting for wager</h2>
              <p className="mb-4 text-sm text-cream/80">
                The clue stays hidden until the wager locks.
              </p>
            </>
          ) : (
            <h2 className="mb-5 text-4xl font-black">{hostClueText}</h2>
          )}
          {awaitingDoublePortionWager ? null : (
            <p className="mb-5 rounded-xl bg-black/30 p-3 text-xl text-gold">
              Answer: {revealed ? game.public.revealedAnswer || answer : answer}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            {revealed ? (
              <>
                <p className="w-full text-lg text-cream/80">The answer is on the shared board.</p>
                <Button onClick={() => void dismissRevealedClue(code, hostId)}>Back to board</Button>
              </>
            ) : null}
            {!revealed && (game.meta.phase === 'clue' || (game.meta.phase === 'answering' && !buzz)) ? (
              <Button onClick={() => void openBuzzing(code, hostId)}>Open buzzing</Button>
            ) : null}
            <BuzzOpensIn
              phase={game.meta.phase}
              buzzOpensAt={game.public.buzzOpensAt}
              className="w-full text-lg text-cream/80"
            />
            {game.meta.phase === 'buzzOpen' && !buzz ? (
              <p className="w-full text-lg text-cream/80">Buzzing is open.</p>
            ) : null}
            {!revealed && (game.meta.phase === 'answering' || game.meta.phase === 'buzzOpen') && buzz ? (
              <>
                <p className="w-full text-lg text-cream/80">
                  Answering: {game.teams[buzz.teamId]?.name} via {game.players[buzz.playerId]?.name}
                </p>
                {game.meta.slowBuzzDiscount ? (
                  <p className="w-full text-lg text-cream/80">
                    A wrong answer will cost {formatMoney(wrongAnswerCost(game.meta, game.public))}
                  </p>
                ) : null}
                <Button onClick={() => void judgeBuzz(code, hostId, true)}>Correct</Button>
                <Button variant="danger" onClick={() => void judgeBuzz(code, hostId, false)}>
                  Incorrect
                </Button>
              </>
            ) : null}
            {game.meta.phase === 'doublePortion' ? (
              <>
                <p className="w-full text-lg text-cream/80">
                  Wager: {formatMoney(game.public.doublePortionWager, 'waiting')}
                </p>
                <Button
                  disabled={!doublePortionReady}
                  onClick={() => void judgeDoublePortion(code, hostId, true)}
                >
                  Correct
                </Button>
                <Button
                  variant="danger"
                  disabled={!doublePortionReady}
                  onClick={() => void judgeDoublePortion(code, hostId, false)}
                >
                  Incorrect
                </Button>
              </>
            ) : null}
            {!revealed ? (
              <>
                <Button variant="secondary" onClick={() => void revealSkip(code, hostId)}>
                  Reveal/skip
                </Button>
                <Button
                  variant="secondary"
                  disabled={game.meta.mode === 'ffa' || !everyTeamGuessed}
                  onClick={() => void anotherRound(code, hostId)}
                >
                  Another round
                </Button>
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {game.meta.phase === 'lastTrumpetWager' || game.meta.phase === 'lastTrumpetAnswer' ? (
        <section className="rounded-2xl border border-gold/30 bg-white/5 p-6">
          <h2 className="mb-2 text-3xl font-black text-gold">{LAST_TRUMPET}</h2>
          <p className="mb-4 text-xl">{setData.lastTrumpet.category}</p>
          <p className="mb-4 text-3xl font-black">{setData.lastTrumpet.clue}</p>
          {game.meta.phase === 'lastTrumpetWager' ? (
            <p className="mb-4 text-cream/80">
              Contestants see the category only. Lock wagers to reveal the clue on the board.
            </p>
          ) : null}
          <p className="mb-4 rounded-xl bg-black/30 p-3 text-xl text-gold">
            Answer: {game.hostOnly?.answers.lastTrumpet}
          </p>
          <div className="mb-4 space-y-1 text-sm text-cream/80">
            {activeTeamIds
              .filter(([, team]) => team.score > 0)
              .map(([teamId, team]) => {
                const entry = game.lastTrumpet?.[teamId];
                const status =
                  game.meta.phase === 'lastTrumpetWager'
                    ? entry?.wagerBy
                      ? `wager $${entry.wager}`
                      : 'waiting for wager'
                    : entry?.answerBy
                      ? `$${entry.wager} · answer in`
                      : `$${entry?.wager ?? 0} · waiting for answer`;
                return (
                  <p key={teamId}>
                    {team.name}: {status}
                  </p>
                );
              })}
          </div>
          {game.meta.phase === 'lastTrumpetWager' ? (
            <Button onClick={() => void lockLastTrumpetWagers(code, hostId, setData.lastTrumpet.clue)}>
              Lock wagers
            </Button>
          ) : (
            <Button onClick={() => void lockLastTrumpetAnswers(code, hostId)}>Lock answers</Button>
          )}
        </section>
      ) : null}

      {game.meta.phase === 'lastTrumpetReveal' ? (
        <section className="rounded-2xl border border-gold/30 bg-white/5 p-6">
          <h2 className="mb-4 text-3xl font-black text-gold">{LAST_TRUMPET} Reveal</h2>
          {game.public.revealQueue[game.public.revealIndex] ? (
            <div className="space-y-3">
              <p className="text-xl">
                {game.teams[game.public.revealQueue[game.public.revealIndex].teamId]?.name}
              </p>
              <p>Wager: {formatMoney(game.public.revealQueue[game.public.revealIndex].wager, '$0')}</p>
              <p>Answer: {game.public.revealQueue[game.public.revealIndex].answer || '(blank)'}</p>
              <Button onClick={() => void judgeLastTrumpet(code, hostId, true)}>Correct</Button>
              <Button variant="danger" onClick={() => void judgeLastTrumpet(code, hostId, false)}>
                Incorrect
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      {game.meta.phase === 'ended' ? (
        <section className="rounded-2xl border border-gold/30 bg-white/5 p-6 text-center">
          <h2 className="mb-4 text-4xl font-black text-gold">Game complete</h2>
          <div className="flex justify-center gap-2">
            <Button onClick={() => void playAgain(code, hostId)}>Play again</Button>
            <Button variant="danger" onClick={() => setConfirmEnd(true)}>
              End game
            </Button>
          </div>
        </section>
      ) : null}

      {offlinePlayers.length > 0 ? (
        <section className="rounded-2xl border border-cream/15 bg-white/5 p-4">
          <h4 className="mb-1 font-black text-gold">Offline contestants</h4>
          <p className="mb-3 text-sm text-cream/70">
            Remove a ghost if they rejoined from another device. Their name is then free to use.
          </p>
          <ul className="max-w-lg space-y-2">
            {offlinePlayers.map(([uid, player]) => (
              <li key={uid} className="flex items-center gap-3 text-sm">
                <span className="min-w-0 flex-1 truncate font-bold">
                  {player.name}
                  {player.teamId && game.teams[player.teamId]?.name
                    ? ` · ${game.teams[player.teamId].name}`
                    : ''}
                </span>
                <Button
                  variant="danger"
                  className="shrink-0 px-3 py-1 text-sm"
                  onClick={() => {
                    setKickError('');
                    void kickGhost(code, hostId, uid).catch((err) => {
                      setKickError(err instanceof Error ? err.message : 'Could not remove that contestant.');
                    });
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          {kickError ? <p className="mt-3 text-sm text-red-200">{kickError}</p> : null}
        </section>
      ) : null}

      <Scoreboard teams={game.teams} players={game.players} controlPlayerId={game.public.controlPlayerId} />

      {confirmLastTrumpet ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-gold/30 bg-navy p-6 text-center shadow-2xl">
            <h2 className="mb-2 text-2xl font-black text-gold">Start {LAST_TRUMPET}?</h2>
            <p className="mb-5 text-cream/80">
              {unusedCount > 0
                ? `${unusedCount} clue${unusedCount === 1 ? ' was' : 's were'} never opened and can be reused in this set.`
                : 'Every regular clue has been opened.'}
              {clue && !revealed ? ' The current clue will close without showing the answer on the board.' : ''}
            </p>
            <div className="flex justify-center gap-2">
              <Button variant="secondary" onClick={() => setConfirmLastTrumpet(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setConfirmLastTrumpet(false);
                  void startLastTrumpet(code, hostId, setData.lastTrumpet);
                }}
              >
                Start {LAST_TRUMPET}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmEnd ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-gold/30 bg-navy p-6 text-center shadow-2xl">
            <h2 className="mb-2 text-2xl font-black text-gold">End this game?</h2>
            <p className="mb-5 text-cream/80">This closes the room for everyone.</p>
            <div className="flex justify-center gap-2">
              <Button variant="secondary" onClick={() => setConfirmEnd(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirmEnd(false);
                  void endGame(code, hostId);
                }}
              >
                End game
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
