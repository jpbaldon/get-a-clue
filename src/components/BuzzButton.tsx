'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';

import { BUZZ_COOLDOWN_STORAGE_KEY } from '@/lib/constants';
import { clampBuzzCooldownSeconds } from '@/lib/game';

interface BuzzButtonProps {
  code: string;
  uid: string;
  clueKey: string;
  live: boolean;
  /** The team already guessed, so tapping does nothing: it neither buzzes nor starts a cooldown. */
  lockedOut?: boolean;
  cooldownSeconds?: number;
  onBuzz: () => void;
}

const BUZZ_COOLDOWN_EVENT = 'get-a-clue-buzz-cooldown';

export function BuzzButton({ code, uid, clueKey, live, lockedOut = false, cooldownSeconds, onBuzz }: BuzzButtonProps) {
  const fillRef = useRef<HTMLSpanElement>(null);
  const cooldownMs = clampBuzzCooldownSeconds(cooldownSeconds) * 1000;
  const scope = `${code}:${uid}:${clueKey}`;
  const until = useSyncExternalStore(
    subscribeCooldown,
    () => readCooldownUntil(scope),
    () => 0,
  );
  const cooling = cooldownMs > 0 && until > 0;

  useEffect(() => {
    if (!cooling) return undefined;

    const remaining = remainingMs(until, cooldownMs);
    // Start partway through if the page was reloaded mid-cooldown.
    const fill = fillRef.current?.animate(
      { transform: [`scaleX(${1 - remaining / cooldownMs})`, 'scaleX(1)'] },
      { duration: remaining, fill: 'forwards' },
    );
    const timer = window.setTimeout(clearCooldown, remaining);
    return () => {
      fill?.cancel();
      window.clearTimeout(timer);
    };
  }, [cooling, cooldownMs, until]);

  const handleClick = () => {
    // Read storage again: another tab may have started a cooldown since the last render.
    if (live && remainingMs(readCooldownUntil(scope), cooldownMs) === 0) {
      onBuzz();
    } else if (cooldownMs > 0) {
      startCooldown(scope, Date.now() + cooldownMs);
    }
  };

  return (
    <button
      type="button"
      disabled={lockedOut}
      // Only `aria-disabled` otherwise: early taps must still register so they can start the cooldown.
      aria-disabled={!live || cooling}
      onClick={handleClick}
      className={`buzz-button block min-h-28 w-full disabled:cursor-not-allowed disabled:opacity-50 appearance-none rounded-full text-5xl shadow-2xl ${
        live ? 'buzz-button-live' : 'buzz-button-idle'
      }`}
    >
      {cooling ? <span ref={fillRef} className="buzz-button-fill" /> : null}
      <span className="buzz-button-label">BUZZ</span>
    </button>
  );
}

/** Never longer than one full cooldown, so a changed device clock cannot lock a player out. */
function remainingMs(until: number, cooldownMs: number): number {
  return Math.max(0, Math.min(cooldownMs, until - Date.now()));
}

function subscribeCooldown(onStoreChange: () => void): () => void {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(BUZZ_COOLDOWN_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(BUZZ_COOLDOWN_EVENT, onStoreChange);
  };
}

/** One stored entry, `scope|until`, survives reloads. An entry for another clue counts as no cooldown. */
function readCooldownUntil(scope: string): number {
  const [storedScope, until] = (localStorage.getItem(BUZZ_COOLDOWN_STORAGE_KEY) ?? '').split('|');
  return storedScope === scope ? Number(until) || 0 : 0;
}

function startCooldown(scope: string, until: number): void {
  localStorage.setItem(BUZZ_COOLDOWN_STORAGE_KEY, `${scope}|${until}`);
  window.dispatchEvent(new Event(BUZZ_COOLDOWN_EVENT));
}

function clearCooldown(): void {
  localStorage.removeItem(BUZZ_COOLDOWN_STORAGE_KEY);
  window.dispatchEvent(new Event(BUZZ_COOLDOWN_EVENT));
}
