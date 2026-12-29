# Player screen

Contestants mostly play on phones, while talking on Discord. What they need now must be visible without scrolling.

## Layout

From top to bottom: the team, its score and who has control (sticky), the clue, team conferral, all scores, and the bar at the bottom.

In the scores, a highlight always means the player's own team. Show which team has control as text only: a highlighted card on your own phone reads as "this is you". The shared board and host controls highlight the team in control instead.

## Buzzer

- During a regular clue the buzzer is the **last** thing in the bottom bar, so it never moves. Put countdowns, notes and errors above it, never below.
- The line above it says why the player cannot buzz: a countdown, someone else is answering, or their team already guessed.
- A tap before the buzzer turns gold starts the early-buzz cooldown. When the team is locked out, taps do nothing.
- Buzz through `save` from `useGameAction`, never `run`. `run` drops calls while another action is pending, and a buzz must never be dropped.
- An error goes away when the phase or clue changes, and as soon as the player buzzes again. An old error above a gold buzzer looks like a rejected tap.

## Wagers and answers

Submit these through `run`. Keep each input's text inside its own form component, so it cannot carry over to the next phase or game. Show the allowed range and block values outside it, rather than letting `game.ts` change them without the player knowing.

The Double Portion clue stays hidden until the wager is locked, and The Last Trumpet clue until the host locks wagers: see [host-screens.md](host-screens.md).
