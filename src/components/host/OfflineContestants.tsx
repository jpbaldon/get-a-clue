import type { GameState } from '@/lib/types';

import { Button } from '../ui';

interface OfflineContestantsProps {
  game: GameState;
  pending: boolean;
  onRemove: (uid: string) => void;
}

export function OfflineContestants({ game, pending, onRemove }: OfflineContestantsProps) {
  const offline = Object.entries(game.players ?? {}).filter(([, player]) => player && !player.connected);
  if (!offline.length) return null;

  return (
    <section className="rounded-2xl border border-cream/15 bg-white/5 p-4">
      <h3 className="mb-1 font-black text-gold">Offline contestants</h3>
      <p className="mb-3 text-sm text-cream/70">
        Remove a ghost if they rejoined from another device. Their name is then free to use.
      </p>
      <ul className="space-y-2">
        {offline.map(([uid, player]) => {
          const teamName = game.teams[player.teamId]?.name;
          return (
            <li key={uid} className="flex items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate font-bold">
                {player.name}
                {teamName ? ` · ${teamName}` : ''}
              </span>
              <Button
                variant="danger"
                className="shrink-0 px-3 py-1 text-sm"
                aria-label={`Remove ${player.name}`}
                disabled={pending}
                onClick={() => onRemove(uid)}
              >
                Remove
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
