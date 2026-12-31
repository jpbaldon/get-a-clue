'use client';

import { useEffect, useState } from 'react';

import { useGameAction } from '@/hooks/useGameAction';
import { useHostShortcuts } from '@/hooks/useHostShortcuts';
import { useOpenBuzzingWhenDue } from '@/hooks/useOpenBuzzingWhenDue';
import { useRevealDoublePortionClue } from '@/hooks/useRevealDoublePortionClue';
import { LAST_TRUMPET, ROUND1_LABEL, ROUND2_LABEL, ROW_COUNT } from '@/lib/constants';
import {
  acknowledgeBuzz,
  adjustTeamScore,
  anotherRound,
  canAdjustScores,
  canStartLastTrumpet,
  clueCategory,
  dismissRevealedClue,
  endGame,
  formatMoney,
  isLastTrumpetPhase,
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
  roundCategoryCount,
  setBuzzCooldownSeconds,
  setBuzzHandicapMaxSeconds,
  setBuzzOnDelay,
  setBuzzOnReveal,
  setSlowBuzzDiscount,
  startLastTrumpet,
  undoLast,
  wrongAnswerLoss,
} from '@/lib/game';
import type { GameState, QuestionSet, UndoSnapshot } from '@/lib/types';

import { ActionBar } from './ActionBar';
import { Board } from './Board';
import { BuzzOpensIn } from './BuzzOpensIn';
import { BuzzRevealSettings } from './BuzzRevealSettings';
import { ConfirmDialog } from './Dialog';
import { AdjustScoreDialog } from './host/AdjustScoreDialog';
import { CluePanel } from './host/CluePanel';
import { GameOverPanel } from './host/GameOverPanel';
import { HostMenu } from './host/HostMenu';
import { HostScores } from './host/HostScores';
import { HostTopBar } from './host/HostTopBar';
import { JudgeButtons } from './host/JudgeButtons';
import { KeyHint } from './host/KeyHint';
import { LastTrumpetPanel } from './host/LastTrumpetPanel';
import { OfflineContestants } from './host/OfflineContestants';
import { Button } from './ui';

interface HostControlProps {
  code: string;
  hostId: string;
  game: GameState;
  setData: QuestionSet;
}

type OpenDialog = 'menu' | 'startLastTrumpet' | 'lockLastTrumpet' | 'endGame' | { adjustTeamId: string } | null;

const UNDO_NAMES: Record<UndoSnapshot['kind'], string> = {
  correct: 'Correct',
  incorrect: 'Incorrect',
  doublePortion: 'Double Portion',
  anotherRound: 'Another round',
  revealSkip: 'Reveal/skip',
};

/** Such as `Incorrect, Blue team`. Empty if there is nothing to undo. */
function undoLabel({ undo, teams, players }: GameState): string {
  if (!undo) return '';
  const teamId = undo.kind === 'doublePortion' ? players[undo.controlPlayerId]?.teamId : undo.buzz?.teamId;
  const judged = undo.kind === 'correct' || undo.kind === 'incorrect' || undo.kind === 'doublePortion';
  const teamName = judged && teamId ? teams[teamId]?.name : '';
  return teamName ? `${UNDO_NAMES[undo.kind]}, ${teamName}` : UNDO_NAMES[undo.kind];
}

function screenTitle({ meta }: GameState): string {
  if (meta.phase === 'ended') return 'Game complete';
  if (isLastTrumpetPhase(meta.phase)) return LAST_TRUMPET;
  return meta.round === 'round1' ? ROUND1_LABEL : ROUND2_LABEL;
}

export function HostControl({ code, hostId, game, setData }: HostControlProps) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const { pending, error, clearError, run, save } = useGameAction();
  const closeDialog = () => setDialog(null);

  const { phase, round, mode } = game.meta;
  const clue = game.public.currentClue;
  const buzz = game.public.buzz;
  const revealed = phase === 'answerRevealed';
  const controller = game.players[game.public.controlPlayerId];

  const isDoublePortion = phase === 'doublePortion';
  const wager = game.public.doublePortionWager;
  const awaitingWager = isDoublePortion && !isPlacedWager(wager);
  // Leave the clue and answer unread until the wager is in: see docs/host-screens.md.
  const clueText = clue && !awaitingWager
    ? game.hostOnly?.clues?.[clue.round]?.[clue.cat]?.[clue.row]
      || setData[clue.round].clues[clue.cat][clue.row]?.text
      || clue.text
    : '';
  const answer = clue && !awaitingWager
    ? (revealed && game.public.revealedAnswer) || game.hostOnly?.answers[clue.round][clue.cat][clue.row] || ''
    : '';

  const activeTeams = Object.entries(game.teams).filter(
    ([, team]) => team && Object.keys(team.memberUids ?? {}).length > 0,
  );
  const teamsWithPoints = activeTeams.filter(([, team]) => team.score > 0);

  const answering = Boolean(buzz) && (phase === 'answering' || phase === 'buzzOpen');
  const canJudgeClue = isDoublePortion ? !awaitingWager && Boolean(clue?.text) : answering;
  const canOpenBuzzing = phase === 'clue' || (phase === 'answering' && !buzz);
  const canStartAnotherRound =
    mode === 'teams'
    && phase === 'buzzOpen'
    && !buzz
    && activeTeams.length > 0
    && activeTeams.every(([teamId]) => game.public.guessed?.[teamId]);

  const revealIndex = game.public.revealIndex ?? 0;
  const canJudgeReveal = phase === 'lastTrumpetReveal' && Boolean(game.public.revealQueue?.[revealIndex]);

  const collectingWagers = phase === 'lastTrumpetWager';
  const collectingLastTrumpet = collectingWagers || phase === 'lastTrumpetAnswer';
  const missingTeams = teamsWithPoints
    .filter(([teamId]) => !game.lastTrumpet?.[teamId]?.[collectingWagers ? 'wagerBy' : 'answerBy'])
    .map(([, team]) => team.name);

  const categories = round === 'round1' ? game.public.round1Categories : game.public.round2Categories;
  const values = round === 'round1' ? game.public.round1Values : game.public.round2Values;
  const usedCount = Object.values(game.public.used ?? {}).filter(Boolean).length;
  const cellCount =
    (roundCategoryCount(game.public, 'round1') + roundCategoryCount(game.public, 'round2')) * ROW_COUNT;
  const unusedCount = cellCount - usedCount;

  useEffect(() => {
    if (phase === 'buzzOpen' && buzz) {
      void acknowledgeBuzz(code, hostId);
    }
  }, [buzz, code, hostId, phase]);

  useOpenBuzzingWhenDue(code, hostId, phase, game.public.buzzOpensAt);
  useRevealDoublePortionClue(code, hostId, phase, wager, clue);

  const judge = (correct: boolean) => {
    if (canJudgeReveal) void run(() => judgeLastTrumpet(code, hostId, correct, revealIndex));
    else if (isDoublePortion) void run(() => judgeDoublePortion(code, hostId, correct));
    else if (buzz) void run(() => judgeBuzz(code, hostId, correct, buzz));
  };
  const startBuzzing = () => void run(() => openBuzzing(code, hostId));
  const undo = () => void run(() => undoLast(code, hostId));
  const lockLastTrumpet = () =>
    void run(() =>
      collectingWagers
        ? lockLastTrumpetWagers(code, hostId, setData.lastTrumpet.clue)
        : lockLastTrumpetAnswers(code, hostId),
    );

  const canJudge = canJudgeClue || canJudgeReveal;
  useHostShortcuts(!dialog && !pending, {
    c: canJudge ? () => judge(true) : undefined,
    x: canJudge ? () => judge(false) : undefined,
    b: canOpenBuzzing ? startBuzzing : undefined,
    u: game.undo ? undo : undefined,
  });

  const clueStatus = (
    <>
      <BuzzOpensIn phase={phase} buzzOpensAt={game.public.buzzOpensAt} />
      {revealed ? <p>The answer is on the shared board.</p> : null}
      {phase === 'buzzOpen' && !buzz ? <p>Buzzing is open.</p> : null}
      {answering && buzz ? (
        <p>
          {game.players[buzz.playerId]?.name ?? 'A contestant'} is answering
          {game.teams[buzz.teamId]?.name ? ` for ${game.teams[buzz.teamId].name}` : ''}
        </p>
      ) : null}
      {answering && game.meta.slowBuzzDiscount ? (
        <p className="text-sm text-cream/80">
          A wrong answer will cost this team {formatMoney(wrongAnswerLoss(game))}
        </p>
      ) : null}
      {isDoublePortion ? <p>Wager: {formatMoney(wager, 'waiting')}</p> : null}
    </>
  );

  let actions = null;
  if (clue) {
    actions = (
      <>
        <JudgeButtons disabled={!canJudgeClue || pending} onJudge={judge} />
        <div className="grid grid-cols-2 gap-2">
          {revealed ? (
            <Button
              className="min-h-12"
              disabled={pending}
              onClick={() => void run(() => dismissRevealedClue(code, hostId))}
            >
              Back to board
            </Button>
          ) : canStartAnotherRound ? (
            <Button
              variant="secondary"
              className="min-h-12"
              disabled={pending}
              onClick={() => void run(() => anotherRound(code, hostId))}
            >
              Another round
            </Button>
          ) : (
            <Button className="min-h-12" disabled={!canOpenBuzzing || pending} onClick={startBuzzing}>
              Open buzzing
              <KeyHint>B</KeyHint>
            </Button>
          )}
          <Button
            variant="secondary"
            className="min-h-12"
            disabled={revealed || pending}
            onClick={() => void run(() => revealSkip(code, hostId))}
          >
            Reveal/skip
          </Button>
        </div>
      </>
    );
  } else if (collectingLastTrumpet) {
    actions = (
      <Button
        className="min-h-16 w-full text-xl"
        disabled={pending}
        onClick={() => (missingTeams.length ? setDialog('lockLastTrumpet') : lockLastTrumpet())}
      >
        {collectingWagers ? 'Lock wagers' : 'Lock answers'}
      </Button>
    );
  } else if (canJudgeReveal) {
    actions = <JudgeButtons disabled={pending} onJudge={judge} />;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <HostTopBar
        title={screenTitle(game)}
        controllerName={controller?.name ?? 'No controller'}
        undoLabel={undoLabel(game)}
        pending={pending}
        onUndo={undo}
        onMenu={() => setDialog('menu')}
      />

      <div className="grid flex-1 content-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-2 lg:row-start-1">
          <HostScores
            game={game}
            onAdjust={canAdjustScores(phase) ? (teamId) => setDialog({ adjustTeamId: teamId }) : undefined}
          />
        </div>
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {phase === 'board' && categories?.length && values?.length ? (
            <Board
              round={round}
              categories={categories}
              values={values}
              used={game.public.used}
              phase={phase}
              onOpen={
                pending
                  ? undefined
                  : (nextRound, cat, row) => void run(() => openCell(code, hostId, nextRound, cat, row, setData))
              }
            />
          ) : null}
          {clue ? (
            <CluePanel
              clue={clue}
              category={clueCategory(game.public, clue)}
              awaitingWager={awaitingWager}
              offlineWagerer={controller && !controller.connected ? controller.name : ''}
              clueText={clueText}
              answer={answer}
            />
          ) : null}
          {isLastTrumpetPhase(phase) ? (
            <LastTrumpetPanel game={game} lastTrumpet={setData.lastTrumpet} teams={teamsWithPoints} />
          ) : null}
          {phase === 'ended' ? (
            <GameOverPanel
              pending={pending}
              onPlayAgain={() => void run(() => playAgain(code, hostId))}
              onEndGame={() => setDialog('endGame')}
            />
          ) : null}
        </div>
        <div className="space-y-4 lg:col-start-2">
          <OfflineContestants
            game={game}
            pending={pending}
            onRemove={(uid) => void run(() => kickGhost(code, hostId, uid))}
          />
          <p className="text-sm text-cream/60">Keep this screen private. Share the board, not this one.</p>
        </div>
      </div>

      <ActionBar error={error} onDismissError={clearError} status={clue ? clueStatus : null}>
        {actions}
      </ActionBar>

      {dialog === 'menu' ? (
        <HostMenu
          canStartLastTrumpet={canStartLastTrumpet(phase)}
          error={error}
          onStartLastTrumpet={() => setDialog('startLastTrumpet')}
          onEndGame={() => setDialog('endGame')}
          onClose={closeDialog}
        >
          <BuzzRevealSettings
            mode={mode}
            buzzOnReveal={Boolean(game.meta.buzzOnReveal)}
            buzzOnDelay={Boolean(game.meta.buzzOnDelay)}
            delaySeconds={game.meta.buzzDelaySeconds}
            cooldownSeconds={game.meta.buzzCooldownSeconds}
            handicapMaxSeconds={game.meta.buzzHandicapMaxSeconds}
            slowBuzzDiscount={Boolean(game.meta.slowBuzzDiscount)}
            onBuzzOnReveal={(enabled) => void save(() => setBuzzOnReveal(code, hostId, enabled))}
            onBuzzOnDelay={(enabled, seconds) => void save(() => setBuzzOnDelay(code, hostId, enabled, seconds))}
            onBuzzCooldown={(seconds) => void save(() => setBuzzCooldownSeconds(code, hostId, seconds))}
            onBuzzHandicapMax={(seconds) => void save(() => setBuzzHandicapMaxSeconds(code, hostId, seconds))}
            onSlowBuzzDiscount={(enabled) => void save(() => setSlowBuzzDiscount(code, hostId, enabled))}
          />
        </HostMenu>
      ) : null}

      {dialog && typeof dialog === 'object' ? (
        <AdjustScoreDialog
          game={game}
          teamId={dialog.adjustTeamId}
          pending={pending}
          onAdjust={(delta) => void run(() => adjustTeamScore(code, hostId, dialog.adjustTeamId, delta))}
          onClose={closeDialog}
        />
      ) : null}

      {dialog === 'startLastTrumpet' ? (
        <ConfirmDialog
          title={`Start ${LAST_TRUMPET}?`}
          confirmLabel={`Start ${LAST_TRUMPET}`}
          disabled={!teamsWithPoints.length || pending}
          onConfirm={() => void run(() => startLastTrumpet(code, hostId, setData.lastTrumpet))}
          onClose={closeDialog}
        >
          {teamsWithPoints.length ? (
            <p>
              {unusedCount > 0
                ? `${unusedCount} clue${unusedCount === 1 ? ' was' : 's were'} never opened and can be reused in this set.`
                : 'Every regular clue has been opened.'}
              {clue && !revealed ? ' The current clue will close without showing the answer on the board.' : ''}
            </p>
          ) : (
            <p>No team has any points to wager, so there would be no one to play it.</p>
          )}
        </ConfirmDialog>
      ) : null}

      {dialog === 'lockLastTrumpet' && collectingLastTrumpet ? (
        <ConfirmDialog
          title={collectingWagers ? 'Lock wagers now?' : 'Lock answers now?'}
          confirmLabel={collectingWagers ? 'Lock wagers' : 'Lock answers'}
          disabled={pending}
          onConfirm={lockLastTrumpet}
          onClose={closeDialog}
        >
          {missingTeams.length ? (
            <p>
              Still waiting for {missingTeams.join(', ')}.{' '}
              {collectingWagers ? 'A missing wager counts as $0.' : 'A missing answer is left blank.'}
            </p>
          ) : (
            <p>Every team is in.</p>
          )}
        </ConfirmDialog>
      ) : null}

      {dialog === 'endGame' ? (
        <ConfirmDialog
          danger
          title="End this game?"
          confirmLabel="End game"
          disabled={pending}
          onConfirm={() => void run(() => endGame(code, hostId))}
          onClose={closeDialog}
        >
          <p>This closes the room for everyone.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
