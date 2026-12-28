'use client';

import {
  DEFAULT_BUZZ_DELAY_SECONDS,
  MAX_BUZZ_COOLDOWN_SECONDS,
  MAX_BUZZ_DELAY_SECONDS,
  MAX_BUZZ_HANDICAP_SECONDS,
  MIN_BUZZ_COOLDOWN_SECONDS,
  MIN_BUZZ_DELAY_SECONDS,
} from '@/lib/constants';
import { clampBuzzCooldownSeconds, clampBuzzDelaySeconds, clampBuzzHandicapSeconds } from '@/lib/game';
import type { GameMode } from '@/lib/types';

import { TextField } from './ui';

/** 0, 0.1, 0.2 and so on, up to the maximum. */
const HANDICAP_OPTIONS = Array.from({ length: MAX_BUZZ_HANDICAP_SECONDS * 10 + 1 }, (_, tenths) => tenths / 10);

interface BuzzRevealSettingsProps {
  mode: GameMode;
  buzzOnReveal: boolean;
  buzzOnDelay: boolean;
  delaySeconds: number;
  cooldownSeconds: number;
  handicapMaxSeconds: number;
  slowBuzzDiscount: boolean;
  onBuzzOnReveal: (enabled: boolean) => void;
  onBuzzOnDelay: (enabled: boolean, seconds: number) => void;
  onBuzzCooldown: (seconds: number) => void;
  onBuzzHandicapMax: (seconds: number) => void;
  onSlowBuzzDiscount: (enabled: boolean) => void;
}

export function BuzzRevealSettings({
  mode,
  buzzOnReveal,
  buzzOnDelay,
  delaySeconds,
  cooldownSeconds,
  handicapMaxSeconds,
  slowBuzzDiscount,
  onBuzzOnReveal,
  onBuzzOnDelay,
  onBuzzCooldown,
  onBuzzHandicapMax,
  onSlowBuzzDiscount,
}: BuzzRevealSettingsProps) {
  const seconds = clampBuzzDelaySeconds(delaySeconds || DEFAULT_BUZZ_DELAY_SECONDS);
  const cooldown = clampBuzzCooldownSeconds(cooldownSeconds);

  return (
    <div className="flex flex-col gap-2">
      <label
        className="flex cursor-pointer items-center gap-2 text-sm font-bold"
        title="Regular clues open buzzing immediately. Double Portion still waits for a wager."
      >
        <input
          type="checkbox"
          checked={buzzOnReveal}
          onChange={(event) => onBuzzOnReveal(event.target.checked)}
          className="size-4 accent-gold"
        />
        Open buzzing when clues are revealed
      </label>
      <label
        className="flex cursor-pointer items-center gap-2 text-sm font-bold"
        title="Regular clues wait this many whole seconds, then buzzing opens. Double Portion still waits for a wager."
      >
        <input
          type="checkbox"
          checked={buzzOnDelay}
          onChange={(event) => onBuzzOnDelay(event.target.checked, seconds)}
          className="size-4 accent-gold"
        />
        Open buzzing after a delay:
      </label>
      <label className={`flex items-center gap-2 text-sm font-bold ${buzzOnDelay ? '' : 'opacity-50'}`}>
        <TextField
          type="number"
          min={MIN_BUZZ_DELAY_SECONDS}
          max={MAX_BUZZ_DELAY_SECONDS}
          step={1}
          disabled={!buzzOnDelay}
          value={seconds}
          onChange={(event) => onBuzzOnDelay(true, clampBuzzDelaySeconds(event.target.value))}
          className="w-20"
        />
        seconds
      </label>
      <label
        className="flex items-center gap-2 text-sm font-bold"
        title="Tapping the buzzer while it cannot accept a buzz starts this wait. 0 turns the penalty off."
      >
        <TextField
          type="number"
          min={MIN_BUZZ_COOLDOWN_SECONDS}
          max={MAX_BUZZ_COOLDOWN_SECONDS}
          step={1}
          value={cooldown}
          onChange={(event) => onBuzzCooldown(clampBuzzCooldownSeconds(event.target.value))}
          className="w-20"
        />
        Early-buzz cooldown (seconds)
      </label>
      <label
        className="flex cursor-pointer items-center gap-2 text-sm font-bold"
        title="A wrong answer costs 10% of the clue value less for each full second buzzing has been open on the clue, down to half. Another round starts at half. Double Portion and The Last Trumpet are not affected."
      >
        <input
          type="checkbox"
          checked={slowBuzzDiscount}
          onChange={(event) => onSlowBuzzDiscount(event.target.checked)}
          className="size-4 accent-gold"
        />
        Smaller penalty for slower buzzes
      </label>
      {mode === 'teams' ? (
        <label
          className="flex items-center gap-2 text-sm font-bold"
          title="Players wait 0.1 seconds longer to buzz for each full correct answer above their team's average, up to this limit. Someone on every team always has no extra wait. Changes apply from the next clue."
        >
          <select
            value={clampBuzzHandicapSeconds(handicapMaxSeconds)}
            onChange={(event) => onBuzzHandicapMax(Number(event.target.value))}
            className="w-20 rounded-xl border border-cream/30 bg-navy-2 px-3 py-2"
          >
            {HANDICAP_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option === 0 ? 'Off' : option}
              </option>
            ))}
          </select>
          Longest extra wait for top players (seconds)
        </label>
      ) : null}
    </div>
  );
}
