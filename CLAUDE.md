# Ludo 2

Real-time multiplayer Ludo: Bun server (rules engine + WebSocket), Vue 3
client, shared TypeScript package. Bun workspace monorepo.

## Engineering principles

- **Design for the bigger picture.** Before implementing any change, work out the right way to fit it into the existing architecture and abstractions — extend the system at its natural seams, don't bolt on a local hack. Choose the solution a senior engineer would consider correct system-wide. If the right way costs significantly more than a narrow quick fix, surface the tradeoff before proceeding.
- **The server decides, the client draws.** Never put a game decision (dice, legality, capture, turn order, result) in the client. Shared pure logic goes in `packages/shared`, which stays framework-free.
- **Docs follow the code.** A change to rules, protocol, options, timings or architecture updates the matching doc in the same commit. `docs/gameplay.md` is the rules spec: if code and spec disagree, fix one of them on purpose — never leave the drift.

## Where to look

| Before you touch…                                | Read                                         |
| ------------------------------------------------ | -------------------------------------------- |
| Rules, turns, options, timers, lifetimes         | [docs/gameplay.md](docs/gameplay.md)         |
| Cell IDs, seats, paths, board drawing            | [docs/board.md](docs/board.md)               |
| Words like vacant, wall, entry square            | [docs/glossary.md](docs/glossary.md)         |
| Server/client structure, persistence, bots, auth | [docs/architecture.md](docs/architecture.md) |
| HTTP routes, WS messages, error codes            | [docs/protocol.md](docs/protocol.md)         |
| Styling, theme, i18n/RTL, sound                  | [docs/ui.md](docs/ui.md)                     |
| Running, tests, env vars, CI, deploy             | [docs/development.md](docs/development.md)   |
| Deferred work, known gaps, unused code           | [docs/roadmap.md](docs/roadmap.md)           |
| Why something is the way it is                   | [docs/decisions/](docs/decisions/)           |

## Gotchas

- **Turn timer is off in development** (server `NODE_ENV` gate + client `import.meta.env.DEV` gate). No countdown, skip or kick locally is expected, not a bug. Change both gates together.
- **Sounds play on Web Audio with the "playback" audio session.** Without that session the iPhone silent switch mutes them. Motion that must match a sound starts at its `audibleAt`; `<audio>` elements cannot tell when they are heard. See [decisions/0009](docs/decisions/0009-web-audio-on-the-playback-session.md).
- **Home column: one token per square, no goal square.** Never stack on `H/si/4`. See [decisions/0003](docs/decisions/0003-home-column-one-token-per-square.md).
- **The board must not mirror in RTL.** Only the chrome around it flips.
- **Match motion is cheap by rule.** UI animates only `transform`/`opacity`, no endless loops, no `backdrop-filter`; the board is one canvas that redraws only while a token moves. See [0007](docs/decisions/0007-grove-design-compositor-only-motion.md) and [0008](docs/decisions/0008-canvas-board.md).
- **Timings live in `TIMINGS`** (`packages/shared/src/constants/rules.ts`). The server deadline and client animations both read them; do not copy the numbers.
- **Translate at the call site.** Every user-facing string goes through vue-i18n; `en.json` is the reference key set for all 15 locales.

## Commands

```bash
bun run dev        # client :8100, server :8200
bun run test       # Vitest (client, server, shared)
bun run types      # type check all workspaces
bun run lint       # oxlint
bun run test:e2e   # Playwright
```

The pre-commit hook runs lint-staged, `types` and `test`.

## Tasks & todos

All implementation work is tracked as Linear issues, **not** in repo files.

- **Project**: [Ludo 2 — Real-time Multiplayer](https://linear.app/morteza67/project/ludo-2-real-time-multiplayer-b73cedf52453) (id `f2727b43-1d7b-4e8e-ad5c-5ec04af336d4`)
- **Team**: Morteza (id `9f19f748-dfb0-4305-af12-dc25a89ea779`)
- **Issue prefix**: `MOR-`

### How to read todos (via Linear MCP)

Before starting work, list open issues for this project to pick the next task. Always pass a `state` and a `limit` — the unfiltered list is too large to read.

```
mcp__plugin_linear_linear__list_issues
  project: f2727b43-1d7b-4e8e-ad5c-5ec04af336d4
  state: Backlog            # or Todo / In Progress
  orderBy: createdAt        # phase order
  limit: 25
```

Fetch a single issue (full description, status, links):

```
mcp__plugin_linear_linear__get_issue
  id: MOR-<n>
```

### How to update status

Move an issue as you progress:

```
mcp__plugin_linear_linear__save_issue
  id: MOR-<n>
  state: "In Progress"      # or "Done" / "Canceled"
```

Add an attachment (PR link, doc) when relevant:

```
mcp__plugin_linear_linear__save_issue
  id: MOR-<n>
  links: [{ url: "...", title: "..." }]
```

### Conventions

- Issues are titled `Phase <n>: <task>`; phase order is the implementation order — do not jump phases without reason.
- TDD: tests-first items are titled `... (TDD)` — write the failing test before the impl in the same issue.
- Architecture lives in [docs/architecture.md](docs/architecture.md), design rationale in [docs/decisions/](docs/decisions/), deferred work and known gaps in [docs/roadmap.md](docs/roadmap.md). Do not duplicate that content into Linear.
- Committing: after finishing every Linear task, create a git commit using /commit-general.
- Pushing: "push" means push the commits to `main`. Every push to `main` runs the Deploy workflow, so it goes to production.
