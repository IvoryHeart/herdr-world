## 1. Browser

- [x] 1.1 Hold audio only while a chime sounds; verify suspension between chimes, a chime after a long idle and overlapping chimes with a fake AudioContext and clock (`web/src/chimes/player.test.ts`).
- [x] 1.2 A refused resume says so once and falls back to the OS sound; verify hung and rejected resumes and the worker policy.
- [x] 1.3 No media session and no microphone; verify by scanning World's sources.
- [x] 1.4 Sounds off silences page and push notifications, including after the page's heartbeat lapses and the worker restarts; verify in `web/src/chimes/chimeHost.test.ts` and `web/src/chimes/chimeCenter.test.ts`.
- [x] 1.5 One-click Chimes switch in the Menu.

## 2. Acceptance

- [ ] 2.1 On macOS with Bluetooth headphones, a chime no longer pauses another tab's video or moves the headphones (Chrome and Safari).
