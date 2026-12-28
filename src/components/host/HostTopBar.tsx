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

function GearIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="mx-auto size-6">
      <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
    </svg>
  );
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
        <GearIcon />
      </Button>
    </header>
  );
}
