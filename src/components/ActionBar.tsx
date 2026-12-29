import type { ReactNode } from 'react';

interface ActionBarProps {
  error: string;
  onDismissError: () => void;
  /** What is happening now, such as who is answering. */
  status?: ReactNode;
  children?: ReactNode;
}

/** Stays at the bottom of the screen, so the next action is always in the same place. */
export function ActionBar({ error, onDismissError, status, children }: ActionBarProps) {
  if (!error && !status && !children) return null;

  return (
    <footer className="sticky bottom-0 z-10 -mx-4 -mb-6 space-y-2 border-t border-cream/15 bg-navy px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {error ? (
        <div role="alert" className="flex items-center gap-3 rounded-xl bg-red-900/70 px-3 py-2 text-sm text-red-100">
          <p className="min-w-0 flex-1">{error}</p>
          <button type="button" className="shrink-0 cursor-pointer font-bold underline" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      ) : null}
      {status ? <div className="text-center font-bold text-cream">{status}</div> : null}
      {children}
    </footer>
  );
}
