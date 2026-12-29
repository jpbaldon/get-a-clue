'use client';

import { useState } from 'react';

import { Button, TextField } from '../ui';

interface WagerFormProps {
  min: number;
  max: number;
  submitLabel: string;
  pending: boolean;
  onSubmit: (wager: number) => void;
}

export function WagerForm({ min, max, submitLabel, pending, onSubmit }: WagerFormProps) {
  const [text, setText] = useState('');
  const wager = /^\d+$/.test(text.trim()) ? Number(text) : null;
  const allowed = wager !== null && wager >= min && wager <= max;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (allowed && !pending) onSubmit(wager);
      }}
    >
      <div className="flex gap-2">
        <TextField
          aria-label="Wager"
          inputMode="numeric"
          placeholder="Wager"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="min-w-0 flex-1"
        />
        <Button type="submit" className="shrink-0" disabled={!allowed || pending}>
          {submitLabel}
        </Button>
      </div>
      <p className={`mt-2 text-sm ${text.trim() && !allowed ? 'font-bold text-red-200' : 'text-cream/70'}`}>
        Whole dollars, from ${min} to ${max}.
      </p>
    </form>
  );
}
