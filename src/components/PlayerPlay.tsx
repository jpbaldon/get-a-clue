'use client';

import { useGameAction } from '@/hooks/useGameAction';
import { useLiveAfter } from '@/hooks/useLiveAfter';
import { LAST_TRUMPET, WAGER_FLOOR } from '@/lib/constants';
import {
  buzz,
  clueCategory,
  doublePortionClueHidden,
  formatMoney,
  isPlacedWager,
  maxDoublePortionWager,
  setDoublePortionWager,
  submitLastTrumpetAnswer,
  submitLastTrumpetWager,
} from '@/lib/game';
import type { PlayerGameView } from '@/lib/game';
import { cellKey } from '@/lib/types';

import { ActionBar } from './ActionBar';
import { BuzzOpensIn } from './BuzzOpensIn';
import { Conferral } from './Conferral';
import { BuzzBar } from './player/BuzzBar';
import { LastTrumpetPlayerPanel } from './player/LastTrumpetPlayerPanel';
import { PlayerCluePanel } from './player/PlayerCluePanel';
import { PlayerTopBar } from './player/PlayerTopBar';
import { WagerForm } from './player/WagerForm';
import { Scoreboard } from './Scoreboard';

interface PlayerPlayProps {
  code: string;
  uid: string;
  game: PlayerGameView;
}

export function PlayerPlay({ code, uid, game }: PlayerPlayProps) {
  const phase = game.meta?.phase;
  const clue = game.public?.currentClue;
  const clueKey = clue ? cellKey(clue.round, clue.cat, clue.row) : '';
  const { pending, error, clearError, run, save } = useGameAction(`${phase}|${clueKey}`);

  const currentBuzz = game.public?.buzz;
  const player = game.players[uid];
  const team = player ? game.teams[player.teamId] ?? null : null;
  const score = team?.score ?? 0;
  const isControl = game.public?.controlPlayerId === uid;
  const controllerName = game.players[game.public?.controlPlayerId ?? '']?.name ?? '';

  const lockedOut = Boolean(player?.teamId && game.public?.lockouts?.[player.teamId] === true);
  const liveForPlayer = phase === 'buzzOpen' && !lockedOut && !currentBuzz;
  const handicapMs = game.public?.buzzHandicaps?.[uid] ?? 0;
  const buzzerLive = useLiveAfter(liveForPlayer, handicapMs);
  const showBuzz = phase === 'clue' || phase === 'buzzOpen' || phase === 'answering';
  const isAnswering = phase === 'answering' || (phase === 'buzzOpen' && Boolean(currentBuzz));

  const isDoublePortion = phase === 'doublePortion';
  const wager = game.public?.doublePortionWager;
  const wagerLocked = isPlacedWager(wager);
  const clueHidden = isDoublePortion && doublePortionClueHidden(clue);

  const collectingLastTrumpet = phase === 'lastTrumpetWager' || phase === 'lastTrumpetAnswer';
  const showConferral =
    Boolean(player?.teamId)
    && game.meta?.mode === 'teams'
    && (Boolean(clue) || collectingLastTrumpet)
    && phase !== 'answerRevealed';

  let buzzStatus = null;
  if (isAnswering) {
    buzzStatus =
      currentBuzz?.playerId === uid
        ? 'You buzzed first. Answer out loud on Discord.'
        : `${game.players[currentBuzz?.playerId ?? '']?.name ?? 'A contestant'} is answering.`;
  } else if (lockedOut) {
    buzzStatus = `${game.meta?.mode === 'teams' ? 'Your team' : 'You'} already guessed on this clue.`;
  } else if (game.meta?.buzzOnDelay || game.public?.buzzOpensAt) {
    buzzStatus = (
      <BuzzOpensIn phase={phase} buzzOpensAt={game.public?.buzzOpensAt} extraWait={liveForPlayer && !buzzerLive} />
    );
  }

  let hiddenMessage = '';
  if (clueHidden && wagerLocked) hiddenMessage = 'Wager locked. The clue is coming up.';
  else if (clueHidden && isControl) hiddenMessage = 'Set your wager before the clue is shown. Your teammates can see it.';
  else if (clueHidden) hiddenMessage = `Waiting for ${controllerName || 'the controller'} to wager. The clue is shown after that.`;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PlayerTopBar team={team} controllerName={controllerName} isControl={isControl} />

      <div className="mx-auto w-full max-w-5xl flex-1 space-y-4">
        {phase === 'board' ? (
          <section className="rounded-2xl border border-cream/15 bg-white/5 p-6 text-center">
            <h2 className="text-2xl font-black text-gold">
              {isControl ? 'Your pick! Name a cell on Discord.' : `${controllerName || 'The controller'} is picking a cell.`}
            </h2>
          </section>
        ) : null}

        {clue ? (
          <PlayerCluePanel
            clue={clue}
            category={clueCategory(game.public, clue)}
            revealedAnswer={phase === 'answerRevealed' ? game.public?.revealedAnswer ?? '' : ''}
            hiddenMessage={hiddenMessage}
          >
            {isDoublePortion && wagerLocked ? (
              <p className="mt-4 text-xl font-black text-gold">Locked wager: {formatMoney(wager)}</p>
            ) : null}
            {isDoublePortion && !wagerLocked && isControl ? (
              <div className="mx-auto mt-4 max-w-md">
                <WagerForm
                  min={WAGER_FLOOR}
                  max={maxDoublePortionWager(score, game.meta?.round ?? clue.round)}
                  submitLabel="Lock wager"
                  pending={pending}
                  onSubmit={(amount) => void run(() => setDoublePortionWager(code, uid, amount))}
                />
              </div>
            ) : null}
          </PlayerCluePanel>
        ) : null}

        {collectingLastTrumpet ? (
          <LastTrumpetPlayerPanel
            game={game}
            score={score}
            pending={pending}
            onWager={(amount) => void run(() => submitLastTrumpetWager(code, uid, amount))}
            onAnswer={(answer) => void run(() => submitLastTrumpetAnswer(code, uid, answer))}
          />
        ) : null}

        {phase === 'lastTrumpetReveal' ? (
          <section className="rounded-2xl border border-gold/30 bg-white/5 p-6 text-center">
            <h2 className="text-3xl font-black text-gold">{LAST_TRUMPET} reveal</h2>
            <p className="mt-2 text-cream/80">The host is revealing answers from lowest score first.</p>
          </section>
        ) : null}

        {phase === 'ended' ? (
          <section className="rounded-2xl border border-gold/30 bg-white/5 p-6 text-center">
            <h2 className="text-4xl font-black text-gold">Game complete</h2>
          </section>
        ) : null}

        {showConferral && player ? (
          <Conferral
            code={code}
            uid={uid}
            teamId={player.teamId}
            players={game.players}
            proposals={game.myConfer}
            phase={phase}
            disabled={currentBuzz?.teamId === player.teamId}
          />
        ) : null}

        <Scoreboard
          teams={game.teams}
          players={game.players}
          controlPlayerId={game.public?.controlPlayerId}
          myTeamId={player?.teamId ?? ''}
          myTeamLabel={game.meta?.mode === 'ffa' ? 'You' : 'Your team'}
        />
      </div>

      <ActionBar error={error} onDismissError={clearError}>
        {clue && showBuzz ? (
          <BuzzBar
            code={code}
            uid={uid}
            clueKey={clueKey}
            live={buzzerLive}
            lockedOut={lockedOut}
            cooldownSeconds={game.meta?.buzzCooldownSeconds}
            handicapMs={handicapMs}
            status={buzzStatus}
            // Not `run`, which drops calls while another action is pending. A buzz must always go through.
            onBuzz={() => void save(() => buzz(code, uid))}
          />
        ) : null}
      </ActionBar>
    </div>
  );
}
