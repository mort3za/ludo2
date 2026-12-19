# 0009 — Game sounds on Web Audio with the "playback" audio session

- **Status:** accepted (2026-12-19). Replaces [0004](0004-pooled-audio-elements.md).

## Context

The dice throw must bounce exactly on the impacts of its sound. On iPhones the
sound came about 150 ms after the bounces, even when the throw started only
after `play()` resolved and took the element's `currentTime`. An `<audio>`
element never tells the page when its sound leaves the speaker: `currentTime`
has no output latency in it, and there is no API for it. So no timing built on
media elements can be exact.

0004 kept sounds on media elements because iOS put Web Audio in the "ambient"
category, which the silent switch mutes. Since iOS 17 a page can set
`navigator.audioSession.type = "playback"`, the same category media elements
use, so the switch no longer mutes Web Audio.

## Decision

Play every game sound on one `AudioContext`
([shared/lib/use-sound.ts](../../apps/client/src/shared/lib/use-sound.ts)):

- Set the audio session to "playback" before the context is made.
- Make and resume the context in user gestures (iOS starts it only there).
- Close the context when the page hides (lock, app switch), when iOS marks it
  "interrupted", or when the game is muted; the next tap makes a fresh one. On
  iOS a context that was running through a lock or an app switch can stay
  silent until the tab is closed, even across reloads (seen on the user's
  iPhone, 2026-12-19; WebKit bugs 276016, 283419).
- Replace a context whose clock (`currentTime`) has not moved since a gesture
  at least 500 ms ago. After an app switch the first new context could still
  be silent, and only a mute and unmute (a second fresh context) brought sound
  back. A context with no sound output has a clock that stands still, whatever
  its state says.
- Decode each file of the pack once, at app start, on a small
  `OfflineAudioContext`. Each play is a one-shot `AudioBufferSourceNode`.
- Start a sound 10 ms ahead on the audio clock and return `audibleAt`: the
  `performance.now()` time when it reaches the speaker (`baseLatency` +
  `outputLatency`). Motion that must match a sound sets its animation's
  `startTime` to `audibleAt` (the document timeline uses the same clock).
- Muted: the closed context frees the audio session, so the game does not
  stop other apps' music.

## Consequences

- The dice throw starts at the moment its sound is heard, within one frame.
- After the page comes back, sound needs one tap first. A spectator who never
  taps hears nothing until then. If iOS gives a silent context, sound comes
  back one tap later.
- Where a browser has no audio output (headless test browsers), the clock
  never moves, so each tap after a pause makes a new context. This does no
  harm.
- No media elements, so the iPhone slowdown from 0004 (one live media session
  per play) cannot come back.
- iOS 16 and older have no audio session API: there the silent switch mutes the
  game.
- "playback" does not mix: as with media elements, a game sound stops music
  from other apps. It now starts at the first tap, not at the first sound.
- Browsers often report Bluetooth latency wrong, so wireless headphones can
  still be a little late.
- Test any audio change on a real iPhone with the silent switch on; headless
  browsers do not run the audio clock.
