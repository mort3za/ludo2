# 0003 — Home column: four squares, one token each

- **Status:** accepted (2026-05-01; code fixed 2026-06-20, MOR-200)

## Context

Classic boards end in a shared center triangle where tokens pile up. At one
point the code drifted to that model: the win check wanted all 4 tokens stacked
on `H/si/4`, and a token could land on an occupied `H/si/4`.

## Decision

- The home column has exactly **4 squares**, `H/si/1..4`. There is **no**
  center or goal square.
- **Each square holds at most one token**, including `H/si/4`.
- A seat **wins when all 4 squares are full**, one token each.
- A token may **pass over** occupied home squares but must **land on** an empty
  one. Overshooting `H/si/4` is illegal (no bounce-back).

## Consequences

- Fill order is free: a token can jump past others to a deeper empty square.
- The win check is "all 4 tokens in the home column on distinct squares"
  (`terminal.ts`); the landing check is in `legalMoves`.
- **Do not reintroduce** a pile-up goal square. Code that treats `H/si/4` as a
  stack is a bug.
