// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { dismissLostChanges, reportLostChanges } from '@/lib/lost-changes';

import { LostChangesNotice } from './LostChangesNotice';

afterEach(() => {
  cleanup();
  dismissLostChanges();
});

it('names each set that lost changes, until dismissed', () => {
  render(<LostChangesNotice />);
  expect(screen.queryByRole('alert')).toBeNull();

  act(() => {
    reportLostChanges('Exodus');
    reportLostChanges('Exodus');
    reportLostChanges('');
  });
  expect(screen.getAllByText(/could not be saved/)).toHaveLength(2);
  expect(screen.getByText(/“Exodus”/)).toBeTruthy();
  expect(screen.getByText(/“Untitled Set”/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(screen.queryByRole('alert')).toBeNull();
});
