'use client';

import {
  DEFAULT_BUZZ_DELAY_SECONDS,
  MAX_BUZZ_COOLDOWN_SECONDS,
  MAX_BUZZ_DELAY_SECONDS,
  MIN_BUZZ_COOLDOWN_SECONDS,
  MIN_BUZZ_DELAY_SECONDS,
} from '@/lib/constants';
import { clampBuzzCooldownSeconds, clampBuzzDelaySeconds } from '@/lib/game';

import { TextField } from './ui';

interface BuzzRevealSettingsProps {
  buzzOnReveal: boolean;
  buzzOnDelay: boolean;
  delaySeconds: number;
  cooldownSeconds: number;
  onBuzzOnReveal: (enabled: boolean) => void;
  onBuzzOnDelay: (enabled: boolean, seconds: number) => void;
  onBuzzCooldown: (seconds: number) => void;
}

export function BuzzRevealSettings({
  buzzOnReveal,
  buzzOnDelay,
  delaySeconds,
  cooldownSeconds,
  onBuzzOnReveal,
  onBuzzOnDelay,
  onBuzzCooldown,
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
        Open buzzing after a delay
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
    </div>
  );
}
