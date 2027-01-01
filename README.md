# Get a Clue

[![CI](https://github.com/jpbaldon/get-a-clue/actions/workflows/ci.yml/badge.svg)](https://github.com/jpbaldon/get-a-clue/actions/workflows/ci.yml)

Get a Clue is a client-only Next.js party game for live groups. Hosts sign in with Google, create question sets in Firestore, and run live rooms from Realtime Database. Players join anonymously from their devices.

## Local Setup

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Fill `.env.local` with the Firebase web app values from Project settings. The app shows a setup banner instead of crashing if the public Firebase values are missing.

Hosts use two devices: `/host/{code}/board` for the Discord screen-share, and `/host/{code}/control` for answers and judging. See `docs/host-screens.md`.

## Firebase Spark Setup

1. Create a Firebase project on the Spark plan.
2. Add a web app and copy its public config into `.env.local`.
3. Enable Authentication providers: Google and Anonymous.
4. Create Firestore in production mode.
5. Create Realtime Database in locked mode.
6. Deploy rules:

```bash
firebase deploy --only firestore:rules,database
```

The app does not require Cloud Functions or paid Firebase services. Firestore stores `questionSets` by owner. Realtime Database stores live games under `games/{code}` and team conferral separately under `confer/{code}` so players do not read host answers or other teams' conferral data.

## Vercel Setup

1. Import the repo into Vercel.
2. Add all `NEXT_PUBLIC_FIREBASE_*` variables from `.env.example`.
3. Deploy with the default Next.js settings.

Because Firebase runs entirely in the browser, Vercel does not need server secrets for this app.

## Scripts

```bash
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:watch
```

## Saving Question Sets

The set editor saves by itself: two seconds after the host stops typing, at least every 15 seconds while they type, and when they leave the page or switch tabs. The corner of the page shows whether everything is saved. If the host closes the tab with unsaved changes, the browser asks first. Each save writes only what changed, so it does not undo changes made elsewhere, such as a live game marking clues as shown.

## Categories per Round

Each question set has 5 or 6 categories per round, chosen in the set editor. New sets start with 5. Sets made before this choice existed have 6. The host can change it at any time, even on an unfinished set. Choosing 5 leaves the last category of each round out of the game, but its clues stay saved with the set and come back if the host chooses 6 again. A set can be hosted once every category it plays is finished. A room keeps the number its set had when the room was created.

## Extra Wait for Top Players

In team games, a player who has answered more buzz-ins correctly than their connected teammates' average waits slightly longer for a live buzzer: 0.1 seconds for each full correct answer above the average. The host sets the longest wait (0.5 seconds by default, or off). Someone on every team always has no extra wait. Waits are set when a clue opens and do not change during it. Free-for-all games have no extra wait.

## Smaller Penalty for Slower Buzzes

On regular clues, a wrong answer costs less the later the player buzzed. It costs the full clue value during the first second after buzzing opens, then 10% of the value less for each further full second, down to half. The clock pauses while someone answers and carries on when buzzing reopens, so a later buzz never costs more than an earlier one. If the host starts another round on the same clue, a wrong answer costs half from the start. The clock is the same for everyone, including top players with an extra wait. After a buzz, the board and the host controls show what a wrong answer will cost. Correct answers always earn the full value. The host can turn this off.

## Testing

Unit tests use [Vitest](https://vitest.dev) and sit beside the code they cover, as `*.test.ts` or `*.test.tsx`. They cover the game rules (buzzing, scoring, refunds, undo, wagers), the lobby, question sets, and the buzz button and its timers.

The game rules run inside Realtime Database transactions, so the tests replace `firebase/database` with a small in-memory version, `src/test/fake-rtdb.ts`. It copies the behavior the game depends on, such as dropping empty values and rejecting `undefined`. The security rules in `database.rules.json` and `firestore.rules` are not tested.

GitHub Actions runs lint, typecheck and tests on every push and pull request.
