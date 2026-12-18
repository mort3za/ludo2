# Ludo 2

Real-time multiplayer Ludo in the browser, for 2 to 8 players — friends, robots,
or both. Also known as Mensch ärgere Dich nicht, Parcheesi, Parchís, Pachisi,
منچ and Fia.

![Screenshot](screenshot.png)

## Features

- **2–8 players.** The board grows with the table: a cross for 4, a star for 5–8.
- **No sign-up.** Click Play, share the link, start.
- **Robot players** with three play styles.
- **House rules:** walls, auto-move, turn timer, start guard, three-sixes limit.
- **Hard to break:** survives refreshes, dropped networks and server restarts.
- **15 languages**, right-to-left Persian and Arabic included.
- **Light and dark** themes.

## Quick start

Needs [Bun](https://bun.sh) ≥ 1.3.

```bash
bun install
bun run dev        # client http://localhost:8100, server :8200
```

> The turn timer is off in development. See
> [docs/development.md](docs/development.md#development-vs-production).

## Documentation

| Doc                                     | Read it for                                      |
| --------------------------------------- | ------------------------------------------------ |
| [gameplay.md](docs/gameplay.md)         | The rules — the spec the server enforces.        |
| [board.md](docs/board.md)               | Board geometry, cell IDs, token path.            |
| [glossary.md](docs/glossary.md)         | What each game word means.                       |
| [architecture.md](docs/architecture.md) | How client, server and shared code fit together. |
| [protocol.md](docs/protocol.md)         | HTTP endpoints and WebSocket messages.           |
| [ui.md](docs/ui.md)                     | Design tokens, theme, i18n, sound.               |
| [development.md](docs/development.md)   | Run, test, debug, release, deploy.               |
| [roadmap.md](docs/roadmap.md)           | Deferred work, known gaps, unused code.          |
| [decisions/](docs/decisions/)           | Why key choices were made.                       |

## Tech

Bun · TypeScript · Vue 3 · Vite · Tailwind CSS v4 · Pinia · vue-i18n ·
SQLite (Drizzle) · Vitest · Playwright · Docker.

## License

Private — all rights reserved.
