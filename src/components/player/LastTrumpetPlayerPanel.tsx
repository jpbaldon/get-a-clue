'use client';

import { useState } from 'react';

import { LAST_TRUMPET } from '@/lib/constants';
import type { PlayerGameView } from '@/lib/game';

import { Button, TextField } from '../ui';

import { WagerForm } from './WagerForm';

interface AnswerFormProps {
  submitLabel: string;
  pending: boolean;
  onSubmit: (answer: string) => void;
}

function AnswerForm({ submitLabel, pending, onSubmit }: AnswerFormProps) {
  const [text, setText] = useState('');
  const answer = text.trim();

  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        // A blank answer would erase one that a teammate already submitted.
        if (answer && !pending) onSubmit(answer);
      }}
    >
      <TextField
        aria-label="Your answer"
        placeholder="Your answer"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="min-w-0 flex-1"
      />
      <Button type="submit" className="shrink-0" disabled={!answer || pending}>
        {submitLabel}
      </Button>
    </form>
  );
}

interface LastTrumpetPlayerPanelProps {
  game: PlayerGameView;
  score: number;
  pending: boolean;
  onWager: (wager: number) => void;
  onAnswer: (answer: string) => void;
}

/** The wager and answer phases. The reveal happens on the shared board. */
export function LastTrumpetPlayerPanel({ game, score, pending, onWager, onAnswer }: LastTrumpetPlayerPanelProps) {
  const wagering = game.meta?.phase === 'lastTrumpetWager';
  const submitted = game.myLastTrumpet;
  const nameOf = (uid: string) => game.players[uid]?.name ?? 'a teammate';

  return (
    <section className="space-y-4 rounded-2xl border border-gold/30 bg-blue-950 p-4 text-center lg:p-8">
      <div>
        <p className="mb-3 font-bold uppercase text-gold">
          {LAST_TRUMPET} · {game.public?.lastTrumpetCategory}
        </p>
        {wagering ? (
          <p className="text-cream/80">Set your wager from the category. The clue is revealed after wagers lock.</p>
        ) : (
          <h2 className="text-xl font-bold leading-snug wrap-anywhere lg:text-4xl">{game.public?.lastTrumpetClue}</h2>
        )}
      </div>
      {score <= 0 ? (
        <p>Your team sits out because its score is not above zero.</p>
      ) : wagering ? (
        <div className="mx-auto max-w-md space-y-3">
          {submitted?.wagerBy ? (
            <p className="font-black text-gold">
              Submitted wager: ${submitted.wager}, by {nameOf(submitted.wagerBy)}
            </p>
          ) : null}
          <WagerForm
            min={0}
            max={score}
            submitLabel={submitted?.wagerBy ? 'Change wager' : 'Submit wager'}
            pending={pending}
            onSubmit={onWager}
          />
        </div>
      ) : (
        <div className="mx-auto max-w-md space-y-3">
          <p className="font-black text-gold">Locked wager: ${submitted?.wager ?? 0}</p>
          {submitted?.answerBy ? (
            <p className="font-black text-gold wrap-anywhere">
              Submitted answer: {submitted.answer}, by {nameOf(submitted.answerBy)}
            </p>
          ) : null}
          <AnswerForm
            submitLabel={submitted?.answerBy ? 'Change answer' : 'Submit answer'}
            pending={pending}
            onSubmit={onAnswer}
          />
        </div>
      )}
    </section>
  );
}
