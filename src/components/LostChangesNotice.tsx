'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';

import { Button } from '@/components/ui';
import { dismissLostChanges, getLostChanges, subscribeLostChanges, type LostChanges } from '@/lib/lost-changes';

const NONE: readonly LostChanges[] = [];

/** Shown on any page, because the host has left the editor by the time its last save gives up. */
export function LostChangesNotice() {
  const lost = useSyncExternalStore(subscribeLostChanges, getLostChanges, () => NONE);
  if (lost.length === 0) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-4 left-4 z-50 max-w-sm space-y-3 rounded-xl bg-red-900 px-4 py-3 text-sm font-bold text-red-100 shadow-lg"
    >
      {lost.map(({ id, title }) => (
        <p key={id}>
          Your latest changes to “{title || 'Untitled Set'}” could not be saved.{' '}
          <Link prefetch={false} href={`/sets/${id}`} className="underline hover:text-cream">
            Open the set to try again
          </Link>{' '}
          before you close or reload this tab.
        </p>
      ))}
      <Button variant="secondary" onClick={() => lost.forEach(({ id }) => dismissLostChanges(id))}>
        Dismiss
      </Button>
    </div>
  );
}
