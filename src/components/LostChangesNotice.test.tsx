// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { reportLostChanges } from '@/lib/lost-changes';

import { LostChangesNotice } from './LostChangesNotice';

afterEach(cleanup);

it('links to each set that lost changes, until dismissed', () => {
  render(<LostChangesNotice />);
  expect(screen.queryByRole('alert')).toBeNull();

  act(() => {
    reportLostChanges('a', 'Exodus');
    reportLostChanges('a', 'Exodus 2');
    reportLostChanges('b', '');
  });
  expect(screen.getByText(/“Exodus 2”/)).toBeTruthy();
  expect(screen.getByText(/“Untitled Set”/)).toBeTruthy();
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/sets/a', '/sets/b']);

  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(screen.queryByRole('alert')).toBeNull();
});
