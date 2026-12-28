'use client';

import { useState } from 'react';

import { applyScore } from '@/lib/game';
import type { GameState } from '@/lib/types';

import { Dialog } from '../Dialog';
import { Button, TextField } from '../ui';

interface AdjustScoreDialogProps {
  game: GameState;
  teamId: string;
  /** Another action is running, so a change made now would be dropped. */
  pending: boolean;
  onAdjust: (delta: number) => void;
  onClose: () => void;
}

export function AdjustScoreDialog({ game, teamId, pending, onAdjust, onClose }: AdjustScoreDialogProps) {
  const [points, setPoints] = useState('');
  const [subtract, setSubtract] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const team = game.teams[teamId];
  if (!team) return null;

  const amount = /^\d{1,6}$/.test(points.trim()) ? Number(points) : 0;
  const delta = subtract ? -amount : amount;
  const nextScore = applyScore(team.score, delta);
  const members = Object.keys(team.memberUids ?? {}).map((uid) => game.players[uid]?.name ?? 'Contestant');

  if (confirming) {
    return (
      <Dialog key="confirm" title="Change this score?" onClose={onClose}>
        <p className="mb-5 text-xl font-black">
          {team.name}: ${team.score} → ${nextScore}
        </p>
        <div className="flex justify-center gap-2">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Back
          </Button>
          <Button
            disabled={pending}
            onClick={() => {
              onClose();
              onAdjust(delta);
            }}
          >
            Change score
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog key="edit" title={`Adjust ${team.name}`} onClose={onClose}>
      <p className="mb-4 text-sm text-cream/70">{members.join(', ')}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (nextScore !== team.score) setConfirming(true);
        }}
      >
        <div className="mb-3 grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant={subtract ? 'secondary' : 'primary'}
            aria-pressed={!subtract}
            onClick={() => setSubtract(false)}
          >
            Add
          </Button>
          <Button
            type="button"
            variant={subtract ? 'primary' : 'secondary'}
            aria-pressed={subtract}
            onClick={() => setSubtract(true)}
          >
            Subtract
          </Button>
        </div>
        <TextField
          autoFocus
          aria-label="Points"
          inputMode="numeric"
          placeholder="Points"
          value={points}
          onChange={(event) => setPoints(event.target.value)}
          className="mb-3 w-full text-center text-xl"
        />
        <p className="mb-5 font-bold">
          ${team.score} → ${nextScore}
        </p>
        <div className="flex justify-center gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={nextScore === team.score}>
            Next
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
