'use client';

import { useEffect } from 'react';

/** Handlers by lowercase key. An undefined handler means the action is not available right now. */
export type HostShortcuts = Record<string, (() => void) | undefined>;

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('input, select, textarea'));
}

export function useHostShortcuts(enabled: boolean, shortcuts: HostShortcuts): void {
  useEffect(() => {
    if (!enabled) return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      shortcuts[event.key.toLowerCase()]?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, shortcuts]);
}
