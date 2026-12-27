# Notifications notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Needs you badge, hidden-page title, toasts and supported app badges share attention counts. Toasts read in plain words (#1847): `NoticeDetail` (`web/src/components/NoticeContent.tsx`) loads `NoticePlainDetail` on the first notice with a detail (kept out of first paint), which shows `plainError` (`web/src/plainErrors.ts`) of a notice's detail; an RPC code and the host the action ran on (`Notice.hostLabel`, set by the store's failure notice) wait under **Details**, with **Copy**. Add a new known reason or code to `plainErrors.ts`, not to a caller.
- OS/Web Push notifications open their exact target; outside-filter targets offer explicit Reveal.
- Settings manages device sounds, motifs and class timbres; Inspector and Group controls set interest.
- TUI/core carry qualified sender/terminal metadata; missing sender claims stay unknown.

**Silencing chimes:**

- One click: Menu → Chimes switch (this device only). Same as Settings → Sounds → Play chimes on this device, or Settings search "mute".
- Off means no sound from World by any route: page and push notifications are silent too, even with no World tab open.
- Quieter rather than off: Settings → Sounds → Volume, or switch single motifs off there.
- One agent: its Inspector or Group interest → Muted; Focus holds every chime for a while.
- If the browser refuses audio after a long idle, World shows one notice; a tap or key turns chimes back on.

**Code:**

- `web/src/components/NoticeContent.tsx`, `web/src/components/NoticePlainDetail.tsx`, `web/src/plainErrors.ts`, `web/src/store.ts` (failure notice: `hostLabel`)
- `web/src/chimes/`
- `server/src/notifications/`
- `shared/chimes.ts`
- `shared/interest.ts`
- `web/src/chimes/chimeHost.ts`
- `web/src/chimes/player.ts` (audio held only while a chime sounds)
- `web/public/task-notifications-sw.js` (push silence; remembers Sounds off)
- `web/src/settings/ShortMenu.tsx` (Menu → Chimes)
- `server/src/notifications/herdr-notification-listener.ts`
- `server/src/world/interest-prune.ts`
- `shared/focus.ts`
- `server/src/world/focus.ts`
- `web/src/world/focus.ts`
- `web/src/world/FocusControls.tsx`

**Tests:**

- `web/src/components/NoticePlainDetail.test.tsx`, `web/src/plainErrors.test.ts`
- `shared/chimes.test.ts`
- `web/src/chimes/player.test.ts`
- `web/src/chimes/chimeHost.test.ts`
- `web/src/chimes/chimeCenter.test.ts`
- `server/src/notifications/herdr-notification-listener.test.ts`
- `server/src/notifications/web-push.test.ts`
- `server/src/world/interest-prune.test.ts`
- `server/src/world/focus.test.ts`
- `web/src/world/town/TownFocus.test.ts`

**Pitfalls:**

- Muting changes chimes, never Needs you items, counts or reception placement.
- Town-master needs-you bypasses Focus only, not mute/device/motif/seen policy.
- A toast dismissal cannot answer or close the underlying durable item.
- OS fallback must respect silence reported by other pages and first-install state.
- Never keep the AudioContext running between chimes, and never set `navigator.mediaSession`: on macOS either can pause other tabs' media or move Bluetooth headphones (#1737).
- CLI asks alert through Herdr; custom notifications are not a substitute for durable asks.
