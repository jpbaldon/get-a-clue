'use client';

import { useState } from 'react';

import { useLiveAfter } from '@/hooks/useLiveAfter';
import { DOUBLE_PORTION, LAST_TRUMPET, WAGER_FLOOR } from '@/lib/constants';
import {
  buzz,
  clueCategory,
  doublePortionClueHidden,
  formatMoney,
  isPlacedWager,
  setDoublePortionWager,
  submitLastTrumpetAnswer,
  submitLastTrumpetWager,
} from '@/lib/game';
import type { PlayerGameView } from '@/lib/game';
import { cellKey } from '@/lib/types';

import { BuzzButton } from './BuzzButton';
import { BuzzOpensIn } from './BuzzOpensIn';
import { Conferral } from './Conferral';
import { Scoreboard } from './Scoreboard';
import { Button, TextField } from './ui';

interface PlayerPlayProps {
  code: string;
  uid: string;
  game: PlayerGameView;
}

export function PlayerPlay({ code, uid, game }: PlayerPlayProps) {
  const [wagerInput, setWagerInput] = useState('');
  const [answer, setAnswer] = useState('');
  const [message, setMessage] = useState('');
  const clue = game.public?.currentClue;
  const category = clueCategory(game.public, clue);
  const wagerLocked = isPlacedWager(game.public?.doublePortionWager);
  const awaitingDoublePortionWager = game.meta?.phase === 'doublePortion' && doublePortionClueHidden(clue);
  const player = game.players[uid];
  const team = player ? game.teams[player.teamId] : null;
  const isControl = game.public?.controlPlayerId === uid;
  const teamLocked = Boolean(player?.teamId && game.public?.lockouts?.[player.teamId] === true);
  const liveForPlayer = game.meta?.phase === 'buzzOpen' && !teamLocked && !game.public?.buzz;
  const handicapMs = game.public?.buzzHandicaps?.[uid] ?? 0;
  const buzzerLive = useLiveAfter(liveForPlayer, handicapMs);
  const showBuzz =
    game.meta?.phase === 'clue' || game.meta?.phase === 'buzzOpen' || game.meta?.phase === 'answering';
  const showConferral =
    Boolean(player?.teamId) &&
    game.meta?.mode === 'teams' &&
    (Boolean(clue) || game.meta?.phase === 'lastTrumpetWager' || game.meta?.phase === 'lastTrumpetAnswer') &&
    game.meta?.phase !== 'answerRevealed';
  const isAnswering = game.meta?.phase === 'answering' || (game.meta?.phase === 'buzzOpen' && Boolean(game.public?.buzz));
  const conferralPaused = Boolean(player?.teamId && game.public?.buzz?.teamId === player.teamId);

  const run = async (action: () => Promise<void>) => {
    try {
      setMessage('');
      await action();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      {team ? (
        <p className="text-center text-cream/80">
          You are on <span className="font-bold" style={{ color: team.color }}>{team.name}</span>.
        </p>
      ) : null}

      {game.meta?.phase === 'board' ? (
        <section className="rounded-2xl border border-cream/15 bg-white/5 p-6 text-center">
          <p className="text-sm uppercase tracking-wide text-cream/60">Control</p>
          <h2 className="text-3xl font-black text-gold">
            {game.players[game.public?.controlPlayerId ?? '']?.name ?? 'Waiting for host'}
          </h2>
          <p className="mt-3 text-cream/80">The controlling player names a cell on Discord.</p>
        </section>
      ) : null}

      {clue ? (
        <section className="rounded-2xl border border-gold/30 bg-blue-950 p-6 text-center">
          <p className="mb-2 text-sm font-bold uppercase text-gold">
            {clue.doublePortion ? DOUBLE_PORTION : formatMoney(clue.value, '')}
          </p>
          {category ? <p className="mb-2 text-xl text-gold">{category}</p> : null}

          {showBuzz && (game.meta?.buzzOnDelay || game.public?.buzzOpensAt) ? (
            // Keeps its height when the countdown ends, so the buzzer does not move as players tap it.
            <div className="mb-4 min-h-8">
              <BuzzOpensIn
                phase={game.meta?.phase}
                buzzOpensAt={game.public?.buzzOpensAt}
                extraWait={liveForPlayer && !buzzerLive}
                className="text-2xl font-black text-gold"
              />
            </div>
          ) : null}

          {showBuzz ? (
            <BuzzButton
              code={code}
              uid={uid}
              clueKey={cellKey(clue.round, clue.cat, clue.row)}
              live={buzzerLive}
              cooldownSeconds={game.meta?.buzzCooldownSeconds}
              onBuzz={() => void run(() => buzz(code, uid))}
            />
          ) : null}

          {showBuzz && handicapMs > 0 && !teamLocked ? (
            // Below the buzzer, so the buzzer does not move when this comes or goes.
            <p className="mb-6 text-sm text-cream/80">
              You&apos;re on a roll! Your buzzer turns gold {handicapMs / 1000} s later on this clue.
            </p>
          ) : null}

          {isAnswering ? (
            <p className="mb-6 text-2xl font-black text-gold">
              {game.public?.buzz?.playerId === uid
                ? 'You buzzed first. Answer out loud on Discord.'
                : `${game.players[game.public?.buzz?.playerId ?? '']?.name ?? 'A contestant'} is answering.`}
            </p>
          ) : null}

          {awaitingDoublePortionWager ? (
            <p className="text-lg text-cream/80">
              {wagerLocked
                ? 'Wager locked. The clue is coming up.'
                : 'Lock a wager from the category. The clue is revealed after the wager is locked.'}
            </p>
          ) : (
            <h2 className="text-4xl font-black">{clue.text}</h2>
          )}
          {game.meta?.phase === 'answerRevealed' ? (
            <p className="mt-6 text-3xl font-black text-gold">{game.public?.revealedAnswer || ''}</p>
          ) : null}

          {game.meta?.phase === 'doublePortion' ? (
            <div className="mx-auto mt-6 max-w-md space-y-3">
              {wagerLocked ? (
                <p className="text-xl font-black text-gold">
                  Locked wager: {formatMoney(game.public?.doublePortionWager)}
                </p>
              ) : (
                <>
                  <p className="text-lg text-cream/80">
                    {isControl
                      ? 'Set your wager before the clue is shown. Your teammates can see it.'
                      : `Waiting for ${game.players[game.public?.controlPlayerId ?? '']?.name ?? 'the controller'} to wager.`}
                  </p>
                  <p className="text-xl font-black text-gold">
                    Current wager: {formatMoney(game.public?.doublePortionWager, 'not set')}
                  </p>
                  {isControl ? (
                    <div className="flex gap-2">
                      <TextField
                        type="number"
                        min={WAGER_FLOOR}
                        max={Math.max(team?.score ?? 0, clue.value ?? 0)}
                        value={wagerInput}
                        onChange={(event) => setWagerInput(event.target.value)}
                        placeholder="Wager"
                        className="flex-1"
                      />
                      <Button
                        disabled={!wagerInput.trim()}
                        onClick={() => void run(() => setDoublePortionWager(code, uid, Number(wagerInput)))}
                      >
                        Lock wager
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      {showConferral && player ? (
        <Conferral
          code={code}
          uid={uid}
          teamId={player.teamId}
          players={game.players}
          proposals={game.myConfer}
          disabled={conferralPaused}
        />
      ) : null}

      {game.meta?.phase === 'lastTrumpetWager' || game.meta?.phase === 'lastTrumpetAnswer' ? (
        <section className="rounded-2xl border border-gold/30 bg-white/5 p-6">
          <h2 className="mb-2 text-3xl font-black text-gold">{LAST_TRUMPET}</h2>
          <p className="mb-2 text-xl">{game.public?.lastTrumpetCategory}</p>
          {game.meta.phase === 'lastTrumpetAnswer' ? (
            <p className="mb-4 text-3xl font-black">{game.public?.lastTrumpetClue}</p>
          ) : (
            <p className="mb-4 text-cream/80">Set your wager from the category. The clue is revealed after wagers lock.</p>
          )}
          {(team?.score ?? 0) <= 0 ? (
            <p>Your team sits out because its score is not above zero.</p>
          ) : game.meta.phase === 'lastTrumpetWager' ? (
            <div className="space-y-3">
              <TextField
                type="number"
                min={0}
                max={team?.score ?? 0}
                value={wagerInput}
                onChange={(event) => setWagerInput(event.target.value)}
                className="w-full"
              />
              <Button onClick={() => void run(() => submitLastTrumpetWager(code, uid, Number(wagerInput)))}>
                Submit wager
              </Button>
              {game.myLastTrumpet?.wagerBy ? (
                <p className="text-sm text-cream/70">
                  Submitted wager ${game.myLastTrumpet.wager} by{' '}
                  {game.players[game.myLastTrumpet.wagerBy]?.name ?? 'teammate'}.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xl font-black text-gold">
                Locked wager: ${game.myLastTrumpet?.wager ?? 0}
              </p>
              <TextField
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder="Your answer"
                className="w-full"
              />
              <Button onClick={() => void run(() => submitLastTrumpetAnswer(code, uid, answer))}>
                Submit answer
              </Button>
              {game.myLastTrumpet?.answerBy ? (
                <p className="text-sm text-cream/70">
                  Answer submitted by {game.players[game.myLastTrumpet.answerBy]?.name ?? 'teammate'}.
                </p>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {game.meta?.phase === 'lastTrumpetReveal' ? (
        <section className="rounded-2xl border border-gold/30 bg-white/5 p-6 text-center">
          <h2 className="text-3xl font-black text-gold">{LAST_TRUMPET} reveal</h2>
          <p className="mt-2 text-cream/80">The host is revealing answers from lowest score first.</p>
        </section>
      ) : null}

      {game.meta?.phase === 'ended' ? (
        <section className="rounded-2xl border border-gold/30 bg-white/5 p-6 text-center">
          <h2 className="text-4xl font-black text-gold">Game complete</h2>
        </section>
      ) : null}

      {message ? <p className="rounded-xl bg-red-900/50 p-3 text-red-100">{message}</p> : null}

      <Scoreboard
        teams={game.teams}
        players={game.players}
        controlPlayerId={game.public?.controlPlayerId}
      />
    </div>
  );
}
