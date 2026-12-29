@AGENTS.md

Host / Discord display rules: [docs/host-screens.md](docs/host-screens.md)

## Code review ladder

Effort level for `/review-pr` and `/code-review`, chosen by the paths a pull request touches. A pull request gets the highest level that any of its paths calls for.

| Level | Paths | Why |
|---|---|---|
| `high` | `database.rules.json`, `firestore.rules`, `src/lib/firebase.ts`, `src/hooks/useAuth.tsx` | The app has no server, so these rules and the sign-in code are the only thing that keeps players from reading host answers or changing other people's games and question sets. |
| `high` | `src/lib/sets-api.ts` | It saves and deletes hosts' question sets, the only data that lasts beyond a game, so a mistake here loses work. |
| `high` | `.github/workflows/**`, `firebase.json`, `package.json`, `pnpm-lock.yaml`, `next.config.ts` | A mistake here can break building or deploying the app for everyone, or bring in an unsafe dependency. |
| `medium` | `src/lib/game.ts` and the rest of `src/lib/**`, `src/hooks/**` | Live game logic. A mistake can spoil a game in progress, but game data is short-lived and the database rules still limit who can write what. |
| `medium` | `src/app/**`, `src/components/**`, `docs/**`, `README.md`, `CLAUDE.md`, tests | Screens, documentation and tests, where a mistake is visible and cheap to fix. |

Use `xhigh` only for a release-gating overhaul of a `high` area, and only after a person confirms it.

A path that matches no row is judged when a review first meets it, and then added here.
