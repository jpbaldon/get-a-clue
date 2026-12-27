import { Button } from '../ui';

import { KeyHint } from './KeyHint';

interface HostTopBarProps {
  title: string;
  controllerName: string;
  /** What Undo would take back, or an empty string if there is nothing to undo. */
  undoLabel: string;
  pending: boolean;
  onUndo: () => void;
  onMenu: () => void;
}

export function HostTopBar({ title, controllerName, undoLabel, pending, onUndo, onMenu }: HostTopBarProps) {
  return (
    <header className="sticky top-0 z-10 -mx-4 -mt-6 flex items-center gap-2 border-b border-cream/15 bg-navy px-4 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-cream/70">{title}</p>
        <p className="truncate text-lg font-black leading-tight text-gold">
          <span className="text-sm font-bold text-cream/70">Control: </span>
          {controllerName}
        </p>
      </div>
      <Button
        variant="secondary"
        className="min-h-14 max-w-[45%] shrink-0 px-3 py-1 leading-tight"
        disabled={!undoLabel || pending}
        onClick={onUndo}
      >
        <span className="block">
          Undo{undoLabel ? <span className="sr-only">: </span> : null}
          <KeyHint>U</KeyHint>
        </span>
        {undoLabel ? <span className="block truncate text-xs text-cream/70">{undoLabel}</span> : null}
      </Button>
      <Button variant="secondary" className="min-h-14 min-w-12 shrink-0 px-3" aria-label="Game menu" onClick={onMenu}>
        <span aria-hidden>⋯</span>
      </Button>
    </header>
  );
}
