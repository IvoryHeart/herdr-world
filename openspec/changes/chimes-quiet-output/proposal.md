## Why

On a Mac with headphones, a World chime paused the video playing in another
browser tab and made the headphones reconnect (#1737). World created one
AudioContext on the first gesture and kept it running for the life of the
page, so the page held the audio output all the time. With Sounds off, push
notifications still played the system sound once a tab's heartbeat lapsed
(a closed or throttled tab), and Ranger task notifications were never silent.

## What Changes

- The chime player resumes its audio just before a chime and suspends it once
  the chime's last note has ended, with `latencyHint: "playback"`. After the
  first unlock, taps and keys no longer touch audio.
- A refused resume (the browser wants a new gesture) drops that chime, shows
  one notice and leaves the sound to the OS until the next tap or key.
- World never sets a media session or asks for a microphone (a test scans).
- Sounds off means silent by every route: page notifications and push, which
  the notification worker remembers in Cache Storage across restarts.
- The Menu gets a one-click Chimes switch (this device only).

## Capabilities

### Modified Capabilities

- `world-surfaces/notifications`: Chimes.

## Impact

- `web/src/chimes/player.ts`, `web/src/chimes/chimeHost.ts`,
  `web/src/chimes/chimeCenter.ts`, `web/src/store/notifications.ts`,
  `web/public/task-notifications-sw.js`, `web/src/settings/ShortMenu.tsx`
- Storage: `herdr-world-chimes` (worker Cache Storage) in
  `server/src/storage/catalog.ts`.
