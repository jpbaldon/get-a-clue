import type { Team } from '@/lib/types';

interface PlayerTopBarProps {
  team: Team | null;
  /** Empty if nobody has control yet. */
  controllerName: string;
  isControl: boolean;
}

export function PlayerTopBar({ team, controllerName, isControl }: PlayerTopBarProps) {
  return (
    <header className="sticky top-0 z-10 -mx-4 flex items-center gap-3 border-b border-cream/15 bg-navy px-4 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-black leading-tight" style={{ color: team?.color }}>
          {team?.name ?? 'No team'}
        </p>
        <p className={`truncate text-sm font-bold ${isControl ? 'text-gold' : 'text-cream/70'}`}>
          {isControl ? 'You have control' : `Control: ${controllerName || 'waiting for host'}`}
        </p>
      </div>
      {team ? (
        <p className="shrink-0 text-3xl font-black text-gold">
          <span className="sr-only">Your score: </span>${team.score}
        </p>
      ) : null}
    </header>
  );
}
