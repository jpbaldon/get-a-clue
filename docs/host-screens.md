# Host screens (Discord board vs control)

The host screen-shares the **board** on Discord. Everyone in the call can see that screen. Treat it as a contestant-visible surface.

## Hard rule

Anything contestants must not know yet **must not be rendered on the board screen**. Do not put it in the board route’s UI, layout, title, scoreboard, CSS (hidden text), or debug overlays.

That includes:

- Clue answers, until the host uses Reveal/skip (then `public.revealedAnswer` is shown with the clue)
- The Last Trumpet clue until wagers are locked (`public.lastTrumpetClue` stays null in the wager phase)
- The Last Trumpet answer before the host reveals a team
- Which cells are Double Portion, until that cell is opened (then it is public)
- Host judging controls (Correct / Incorrect / Reveal / Undo and what it would undo / score adjustment / Open buzzing / buzz-on-reveal / buzz-after-delay / early-buzz cooldown / longest extra wait for top players / smaller penalty for slower buzzes)
- Host Remove for offline contestants (ghosts who left a device and may rejoin under a new name)
- Host-only data from `hostOnly` (answers, Double Portion map)

The board client must not fetch the question set from Firestore and must not subscribe to `hostOnly`. Use the public/player child listeners only (`meta`, `public`, `players`, `teams`). Opening a cell from the board may write via a host transaction; do not render unused Double Portion marks. After Reveal/skip, the board may render `public.revealedAnswer`. The host dismisses that view (Continue on the board, or Back to board on controls) to return to the grid.

## Two host devices (required)

The same Google host signs in on **two different browsers/devices** (`localStorage` device id must differ; two tabs in one browser do not count).

| Device | Route | Role |
|--------|--------|------|
| Shared display | `/host/[code]/board` | Public lobby, then the board. Fits one viewport. Host may click cells. Never render unrevealed answers. |
| Controls | `/host/[code]/control` | Answers, judging, lobby settings, and the same cell picker. |

`/host/[code]` is pairing: copy both URLs, claim one role per device. Do not start the game until both roles have fresh heartbeats from different device ids.

## Controls layout

The controls are used on phones and laptops. The next action always sits in the bar at the bottom. During a clue, Correct and Incorrect keep their place and are disabled when there is nothing to judge: never hide them or put another button there. Rarely used settings, starting The Last Trumpet and ending the game live in the game menu.

Run host actions through `useGameAction`, which drops double taps and shows errors. Pass judging functions the buzz or team the host was looking at, so a late tap cannot judge a different one.

## Opening cells

Cell clicks are allowed on **both** host screens. The board still must not render unrevealed answers or unused Double Portion marks.

## Last Trumpet

Contestants wager from the **category only**. Do not put `public.lastTrumpetClue` on the board (or in `public`) until the host locks wagers. After that, show the clue so they can answer. Wagers must not change once the clue is public. Answers stay off the board until the host reveals a team.

## Double Portion

Hosts do not choose Double Portion cells in the set editor. At game start (and Play again), pick **1** Round 1 cell and **2** Round 2 cells at random. Store the map only under `hostOnly`. When that cell is opened, the board and players may see that it is Double Portion and the **category**, but `public.currentClue.text` stays empty until the controlling player locks a wager. Then the host copies the clue onto `public` so contestants see it. Do not render the clue on the board before that. The host control screen also hides the clue and answer until the wager is locked — do not read `hostOnly` or the question set into that UI during the wager.

## Board layout

The Discord board must show the **entire** grid (5 or 6 categories by 5 rows, depending on the question set, plus category headers) in the viewport without page scroll. In the lobby it shows the room code and contestant teams. Prefer `dvh` + a filling CSS grid. Compact scores. When a clue is open, replace the grid with the public clue (and Double Portion label only if this clue is one). When the host reveals the answer, keep that clue up and show the public answer until the host continues. While someone is answering a buzz, the board may show what a wrong answer will cost.
