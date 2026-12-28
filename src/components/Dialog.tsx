'use client';

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

import { Button } from './ui';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** `drawer` sits at the right edge on wide screens and at the bottom on phones. */
  variant?: 'center' | 'drawer';
}

/** A modal that is open for as long as it is rendered. The browser traps focus and gives it back on close. */
export function Dialog({ title, onClose, children, variant = 'center' }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const titleId = useId();

  // A layout effect, so closing runs while the element is still in the page and focus can go back.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        // Strict mode closes and reopens it in development. Only a dialog that stayed closed counts.
        if (!event.currentTarget.open) onClose();
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // Dragging from a field to the backdrop also clicks the dialog, so check where the press began.
        if (pressedBackdrop.current && event.target === event.currentTarget) onClose();
      }}
      className={`max-h-dvh overflow-y-auto border border-gold/30 bg-navy text-cream shadow-2xl backdrop:bg-black/70 ${
        variant === 'drawer'
          ? 'mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-2xl lg:mr-0 lg:mb-0 lg:mt-0 lg:h-dvh lg:max-w-md lg:rounded-none'
          : 'm-auto w-[calc(100%-2rem)] max-w-md rounded-2xl'
      }`}
    >
      <div className={variant === 'drawer' ? 'p-5' : 'p-6 text-center'}>
        <div className={variant === 'drawer' ? 'mb-4 flex items-center justify-between gap-3' : 'mb-2'}>
          <h2 id={titleId} className="text-2xl font-black text-gold">
            {title}
          </h2>
          {variant === 'drawer' ? (
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          ) : null}
        </div>
        {children}
      </div>
    </dialog>
  );
}

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}

export function ConfirmDialog({
  title,
  confirmLabel,
  onConfirm,
  onClose,
  children,
  danger = false,
  disabled = false,
}: ConfirmDialogProps) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="mb-5 text-cream/80">{children}</div>
      <div className="flex justify-center gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          disabled={disabled}
          onClick={() => {
            onClose();
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
