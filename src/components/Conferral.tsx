'use client';

import { useState } from 'react';

import { proposeAnswer, unproposeAnswer, upvoteProposal } from '@/lib/game';
import type { Player, Proposal } from '@/lib/types';

import { Button, TextField } from './ui';

interface ConferralProps {
  code: string;
  uid: string;
  teamId: string;
  players: Record<string, Player>;
  proposals: Record<string, Proposal>;
  disabled?: boolean;
}

export function Conferral({ code, uid, teamId, players, proposals, disabled = false }: ConferralProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const memberCount = Object.values(players).filter((player) => player.teamId === teamId).length;
  if (memberCount <= 1) return null;

  const myProposal = proposals[uid];

  const run = async (action: () => Promise<void>) => {
    try {
      setError('');
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update conferral.');
    }
  };

  return (
    <section className="rounded-2xl border border-cream/15 bg-white/5 p-4">
      <h3 className="mb-3 text-xl font-black text-gold">Team conferral</h3>
      {disabled ? (
        <p className="mb-4 text-sm text-cream/80">Conferral is paused while your teammate answers.</p>
      ) : null}
      <div className="mb-4 flex gap-2">
        <TextField
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Propose an answer"
          // The scroll margin keeps the field above the buzzer bar when it gets focus.
          className="min-w-0 flex-1 scroll-mb-60"
          disabled={disabled}
        />
        <Button
          disabled={disabled || !text.trim()}
          onClick={() => {
            void run(async () => {
              await proposeAnswer(code, uid, text.trim());
              setText('');
            });
          }}
        >
          Propose
        </Button>
        {myProposal ? (
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={() => void run(() => unproposeAnswer(code, uid))}
          >
            Unpropose
          </Button>
        ) : null}
      </div>
      {error ? <p className="mb-3 text-sm text-red-200">{error}</p> : null}
      <div className="space-y-2">
        {Object.entries(proposals).map(([proposalUid, proposal]) => (
          <article key={proposalUid} className="rounded-xl bg-black/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-bold">{players[proposalUid]?.name ?? 'Teammate'}</p>
                <p className="text-cream/85">{proposal.text}</p>
              </div>
              <Button
                variant="secondary"
                disabled={disabled || proposalUid === uid || Boolean(proposal.voteUids?.[uid])}
                onClick={() => void run(() => upvoteProposal(code, uid, proposalUid))}
              >
                {Object.keys(proposal.voteUids ?? {}).length} votes
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
