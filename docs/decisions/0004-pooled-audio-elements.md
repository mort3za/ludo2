# 0004 — Game sounds on a pool of `<audio>` elements

- **Status:** superseded by [0009](0009-web-audio-on-the-playback-session.md) (2026-12-19). Accepted 2026-09-08.

## Context

Two things went wrong with sound on iPhones:

1. Playing each sound on a **new cloned `<audio>` element** kept every element
   alive. A match built up hundreds of media sessions and the phone slowed down
   after a few rounds.
2. **Web Audio** looks like the fix, but iOS routes it through the "ambient"
   audio category, which the ringer switch silences. Players heard nothing.

## Decision

Keep media-element playback, but reuse a **small pool per sound** (max 3, see
`shared/lib/use-sound.ts`). Take an idle element; grow the pool only while
plays overlap; when all are busy, restart the oldest.

## Consequences

- Sounds play with the ringer switch on silent, and memory stays flat.
- Never move game sounds to Web Audio, and never create an element per play.
- Headless browsers in local tests do not finish audio playback, so audio
  lifetime numbers measured there are not reliable.
