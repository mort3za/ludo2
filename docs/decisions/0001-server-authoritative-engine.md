# 0001 — Server-authoritative engine, no game framework

- **Status:** accepted (2026-05)

## Context

Ludo is played online between people who may not trust each other's browsers.
The board is simple 2D: cells, tokens, one die.

## Decision

- The server owns the game state and makes every decision: dice (crypto RNG),
  legal moves, captures, turn order, timeouts, results.
- The client is a renderer and an input device. It sends intents (`roll`,
  `move tokenId`) and draws what the server broadcasts.
- No rendering engine (Phaser, Pixi). The board is an SVG in a Vue component.
- Pure board logic (`legalMoves`, `stepPath`, cell IDs) lives in
  `packages/shared`, so the client highlights exactly the moves the server will
  accept — there can be no "highlighted but rejected" mismatch.

## Consequences

- Cheating by editing the client is not possible; the server re-checks every
  move.
- Every action costs one round trip; animations are driven by server events.
- `packages/shared` must stay framework-free and deterministic.
