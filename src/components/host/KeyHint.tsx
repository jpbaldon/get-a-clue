/** The keyboard shortcut for a button. Shown on wide screens only, where there is likely a keyboard. */
export function KeyHint({ children }: { children: string }) {
  return (
    <kbd aria-hidden className="ml-2 hidden rounded border border-current px-1.5 text-xs opacity-60 lg:inline">
      {children}
    </kbd>
  );
}
