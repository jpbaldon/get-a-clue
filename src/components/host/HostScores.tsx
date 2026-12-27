import type { GameState } from '@/lib/types';

interface HostScoresProps {
  game: GameState;
  /** Left out when scores cannot be changed. */
  onAdjust?: (teamId: string) => void;
}

/** Name and score only on phones, where space is short. Wide screens also list each team's players. */
export function HostScores({ game, onAdjust }: HostScoresProps) {
  return (
    <ul aria-label="Scores" className="grid grid-cols-3 gap-2 lg:grid-cols-1">
      {Object.entries(game.teams ?? {}).map(([teamId, team]) => {
        if (!team) return null;
        const members = Object.keys(team.memberUids ?? {});
        const hasControl = members.includes(game.public.controlPlayerId);

        return (
          <li
            key={teamId}
            className={`relative min-w-0 rounded-xl border px-3 py-2 ${
              hasControl ? 'border-gold bg-gold/10' : 'border-cream/15 bg-white/5'
            }`}
          >
            <div className="lg:flex lg:items-center lg:justify-between lg:gap-3">
              <h3 className="truncate text-sm font-black lg:text-lg" style={{ color: team.color }}>
                {team.name}
              </h3>
              <p className="text-lg font-black leading-tight text-gold lg:text-2xl">${team.score}</p>
            </div>
            <ul className="hidden text-sm text-cream/80 lg:block">
              {members.map((uid) => (
                <li key={uid} className="truncate">
                  {game.players[uid]?.name ?? 'Contestant'}
                  {game.players[uid]?.connected ? '' : ' (offline)'}
                </li>
              ))}
            </ul>
            {onAdjust ? (
              <button
                type="button"
                aria-label={`Adjust score for ${team.name}`}
                title="Adjust score"
                onClick={() => onAdjust(teamId)}
                className="absolute inset-0 cursor-pointer rounded-xl transition hover:bg-white/10"
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
