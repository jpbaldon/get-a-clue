import type { ReactNode } from 'react';

import { LAST_TRUMPET } from '@/lib/constants';

import { Dialog } from '../Dialog';
import { Button } from '../ui';

interface HostMenuProps {
  canStartLastTrumpet: boolean;
  error: string;
  onStartLastTrumpet: () => void;
  onEndGame: () => void;
  onClose: () => void;
  /** The buzz settings. */
  children: ReactNode;
}

export function HostMenu({
  canStartLastTrumpet,
  error,
  onStartLastTrumpet,
  onEndGame,
  onClose,
  children,
}: HostMenuProps) {
  return (
    <Dialog variant="drawer" title="Game menu" onClose={onClose}>
      <h3 className="mb-2 font-black text-gold">Buzz settings</h3>
      {children}
      {error ? <p className="mt-3 text-sm text-red-200">{error}</p> : null}
      <div className="mt-6 flex flex-col gap-2 border-t border-cream/15 pt-4">
        {canStartLastTrumpet ? (
          <Button variant="secondary" onClick={onStartLastTrumpet}>
            Start {LAST_TRUMPET}
          </Button>
        ) : null}
        <Button variant="danger" onClick={onEndGame}>
          End game
        </Button>
      </div>
    </Dialog>
  );
}
