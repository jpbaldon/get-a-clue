'use client';

import { useSyncExternalStore } from 'react';

import { Button } from '@/components/ui';
import { dismissLostChanges, getLostChanges, subscribeLostChanges } from '@/lib/lost-changes';

const NONE: readonly string[] = [];

/** Shown on any page, because the host has left the editor by the time its last save gives up. */
export function LostChangesNotice() {
  const titles = useSyncExternalStore(subscribeLostChanges, getLostChanges, () => NONE);
  if (titles.length === 0) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-4 left-4 z-50 max-w-sm space-y-3 rounded-xl bg-red-900 px-4 py-3 text-sm font-bold text-red-100 shadow-lg"
    >
      {titles.map((title) => (
        <p key={title}>Your latest changes to “{title || 'Untitled Set'}” could not be saved.</p>
      ))}
      <Button variant="secondary" onClick={dismissLostChanges}>
        Dismiss
      </Button>
    </div>
  );
}
