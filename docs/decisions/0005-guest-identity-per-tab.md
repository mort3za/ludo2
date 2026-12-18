# 0005 — Guest identity: signed JWT, stored per tab

- **Status:** accepted (2026-05; per-tab storage 2026-06-20)

## Context

Friends should start playing from a shared link with no sign-up. One person
may also open two tabs to test, or to play two seats.

## Decision

- On first need, the client calls `POST /auth/guest`; the server makes a random
  player ID and returns an HS256 JWT (`pid` claim, 7 days).
- The client keeps it in **`sessionStorage`**, not `localStorage`: each tab is
  its own player and tabs never overwrite each other's identity. A reload keeps
  the identity, so reconnect works.
- The room page refreshes the token. Only a `401` throws the identity away; a
  network error or `5xx` (for example during a deploy) keeps it, or the player
  would come back as a new person and lose their seat.
- OAuth / accounts are out of scope for now.

## Consequences

- Closing the tab loses the identity; reopening the link joins as a new player.
- No player profiles or stats yet (the `players` table is unused).
