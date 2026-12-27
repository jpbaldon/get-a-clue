'use client';

import { useState } from 'react';

import { MAX_PLAYERS_TEAMS, MAX_TEAM_NAME_LENGTH, MIN_PLAYERS } from '@/lib/constants';
import { assignPlayerTeam, autoBalanceTeams, hostDevicesReady, kickGhost, setBuzzCooldownSeconds, setBuzzHandicapMaxSeconds, setBuzzOnDelay, setBuzzOnReveal, setLobbyMode, setMaxPlayers, setSlowBuzzDiscount, setTeamName, setTeamsLocked, startGame, teamsAreLocked } from '@/lib/game';
import type { GameMode, GameState } from '@/lib/types';

import { BuzzRevealSettings } from './BuzzRevealSettings';
import { Button, TextField } from './ui';

interface HostLobbyProps {
  code: string;
  hostId: string;
  game: GameState;
}

export function HostLobby({ code, hostId, game }: HostLobbyProps) {
  const [mode, setMode] = useState<GameMode>(game.meta.mode);
  const [teamCount, setTeamCount] = useState(game.meta.teamCount || 3);
  const [cap, setCap] = useState(game.meta.maxPlayers);
  const [error, setError] = useState('');
  const players = Object.entries(game.players ?? {});

  const run = async (action: () => Promise<void>) => {
    try {
      setError('');
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-cream/15 bg-white/5 p-4">
        <h2 className="mb-1 text-2xl font-black text-gold">Lobby controls</h2>
        <p className="mb-4 text-sm text-cream/70">
          Contestants see the lobby on the board screen. Room {code}.
        </p>
        <label className="mb-2 block text-sm font-bold">Mode</label>
        <select
          value={mode}
          onChange={(event) => setMode(event.target.value as GameMode)}
          className="mb-3 w-full rounded-xl border border-cream/30 bg-navy-2 px-3 py-2"
        >
          <option value="teams">Teams</option>
          <option value="ffa">Free-for-all</option>
        </select>
        <label className="mb-2 block text-sm font-bold">Team count</label>
        <TextField
          type="number"
          min={2}
          max={6}
          value={teamCount}
          disabled={mode === 'ffa'}
          onChange={(event) => setTeamCount(Number(event.target.value))}
          className="mb-3 w-full"
        />
        <label className="mb-2 block text-sm font-bold">Join cap</label>
        <TextField
          type="number"
          min={MIN_PLAYERS}
          max={MAX_PLAYERS_TEAMS}
          value={cap}
          onChange={(event) => setCap(Number(event.target.value))}
          className="mb-4 w-full"
        />
        <div className="mb-4">
          <BuzzRevealSettings
            mode={game.meta.mode}
            buzzOnReveal={Boolean(game.meta.buzzOnReveal)}
            buzzOnDelay={Boolean(game.meta.buzzOnDelay)}
            delaySeconds={game.meta.buzzDelaySeconds}
            cooldownSeconds={game.meta.buzzCooldownSeconds}
            handicapMaxSeconds={game.meta.buzzHandicapMaxSeconds}
            slowBuzzDiscount={Boolean(game.meta.slowBuzzDiscount)}
            onBuzzOnReveal={(enabled) => void run(() => setBuzzOnReveal(code, hostId, enabled))}
            onBuzzOnDelay={(enabled, seconds) => void run(() => setBuzzOnDelay(code, hostId, enabled, seconds))}
            onBuzzCooldown={(seconds) => void run(() => setBuzzCooldownSeconds(code, hostId, seconds))}
            onBuzzHandicapMax={(seconds) => void run(() => setBuzzHandicapMaxSeconds(code, hostId, seconds))}
            onSlowBuzzDiscount={(enabled) => void run(() => setSlowBuzzDiscount(code, hostId, enabled))}
          />
        </div>
        {game.meta.mode === 'teams' ? (
          <label
            className="mb-4 flex cursor-pointer items-center gap-2 text-sm font-bold"
            title="Contestants cannot switch teams. You can still move them or auto-balance."
          >
            <input
              type="checkbox"
              checked={teamsAreLocked(game.meta)}
              onChange={(event) => void run(() => setTeamsLocked(code, hostId, event.target.checked))}
              className="size-4 accent-gold"
            />
            Lock players into teams
          </label>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            title="Applying settings rebuilds teams and lets contestants pick again."
            onClick={() => void run(() => setLobbyMode(code, hostId, mode, teamCount))}
          >
            Apply lobby settings
          </Button>
          <Button variant="secondary" onClick={() => void run(() => setMaxPlayers(code, hostId, cap))}>
            Set cap
          </Button>
          <Button variant="secondary" onClick={() => void run(() => autoBalanceTeams(code, hostId))}>
            Auto-balance
          </Button>
          <Button disabled={!hostDevicesReady(game)} onClick={() => void run(() => startGame(code, hostId))}>
            Start game
          </Button>
        </div>
        {!hostDevicesReady(game) ? (
          <p className="mt-3 text-sm text-gold">
            Open the board URL on a second device before starting.
          </p>
        ) : null}
        {error ? <p className="mt-3 text-red-200">{error}</p> : null}
      </div>

      {game.meta.mode === 'teams' ? (
        <div className="rounded-2xl border border-cream/15 bg-white/5 p-4">
          <h4 className="mb-1 font-black text-gold">Team names</h4>
          <p className="mb-3 text-sm text-cream/70">Names show on the board lobby and scoreboard.</p>
          <ul className="max-w-md space-y-2">
            {Object.entries(game.teams ?? {}).map(([teamId, team]) => (
              <li key={teamId}>
                <label className="flex items-center gap-3 text-sm">
                  <span
                    className="size-4 shrink-0 rounded-full"
                    style={{ background: team.color }}
                    aria-hidden
                  />
                  <TextField
                    defaultValue={team.name}
                    maxLength={MAX_TEAM_NAME_LENGTH}
                    key={`${teamId}-${team.name}`}
                    onBlur={(event) => {
                      const next = event.target.value.trim();
                      if (!next) {
                        event.target.value = team.name;
                        return;
                      }
                      if (next === team.name) return;
                      void run(() => setTeamName(code, hostId, teamId, next));
                    }}
                    className="min-w-0 flex-1"
                  />
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {players.length > 0 ? (
        <div className="rounded-2xl border border-cream/15 bg-white/5 p-4">
          <h4 className="mb-1 font-black text-gold">Contestants</h4>
          <p className="mb-3 text-sm text-cream/70">
            {game.meta.mode === 'teams'
              ? teamsAreLocked(game.meta)
                ? 'Teams are locked. Contestants cannot switch. You can still move them.'
                : 'Contestants can still pick a team until you lock them.'
              : 'Each contestant plays solo.'}
            {' '}
            Remove a contestant to free their name if they left and will rejoin from another device.
          </p>
          <ul className="max-w-lg space-y-2">
            {players.map(([uid, player]) => (
              <li key={uid} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="w-36 shrink-0 truncate font-bold">
                  {player.name}
                  {player.connected ? '' : ' (offline)'}
                </span>
                {game.meta.mode === 'teams' ? (
                  <select
                    value={player.teamId}
                    onChange={(event) => void run(() => assignPlayerTeam(code, uid, event.target.value))}
                    className="min-w-0 flex-1 rounded-lg border border-cream/30 bg-navy-2 px-2 py-1"
                  >
                    {!player.teamId ? (
                      <option value="" disabled>
                        Unassigned
                      </option>
                    ) : null}
                    {Object.entries(game.teams ?? {}).map(([teamId, team]) => (
                      <option key={teamId} value={teamId}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="min-w-0 flex-1 text-cream/70">Free-for-all</span>
                )}
                <Button
                  variant="danger"
                  className="shrink-0 px-3 py-1 text-sm"
                  onClick={() => void run(() => kickGhost(code, hostId, uid))}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          {error ? <p className="mt-3 text-red-200">{error}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
