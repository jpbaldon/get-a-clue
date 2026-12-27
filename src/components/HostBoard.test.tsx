// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import type { GameState } from '@/lib/types';
import { CODE, HOST, makeGame } from '@/test/fixtures';

import { HostBoard } from './HostBoard';

/** Bob buzzed on a $1000 clue, 3 seconds after buzzing opened. */
function buzzedClue(): GameState {
  const game = makeGame();
  game.meta.phase = 'answering';
  game.public.currentClue = { round: 'round1', cat: 0, row: 4, text: 'clue', value: 1000, doublePortion: false };
  game.public.buzzOpenedAt = 1_000_000;
  game.public.buzz = { teamId: 'team2', playerId: 'bob', at: 1_003_000 };
  return game;
}

const show = (game: GameState) => render(<HostBoard code={CODE} hostId={HOST} game={game} />);

afterEach(cleanup);

it('shows what a wrong answer will cost once someone buzzes', () => {
  show(buzzedClue());
  expect(screen.queryByText('A wrong answer will cost $700')).not.toBeNull();
});

it('shows no cost before a buzz', () => {
  const game = buzzedClue();
  game.meta.phase = 'buzzOpen';
  game.public.buzz = null;
  show(game);
  expect(screen.queryByText(/wrong answer/i)).toBeNull();
});

it('shows no cost when the setting is off', () => {
  const game = buzzedClue();
  game.meta.slowBuzzDiscount = false;
  show(game);
  expect(screen.queryByText(/wrong answer/i)).toBeNull();
});
