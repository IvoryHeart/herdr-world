# Shared surfaces notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Town, Board, Desk and Spaces share the shell, host filter and operational contexts.
- Desktop and phone use the same qualified selection and accessibility contracts.
- Spaces in Zen: on a desktop the navigator is a left-edge rail that slides open on hover or focus (`web/src/styles/layout/sidebar.css`), and the rail itself is a tab stop named Workspaces so the keyboard can open it before it has loaded (`web/src/appShellLayout.tsx`); on a phone Spaces' list is its own screen (`zenOnMobileList`). The navigator loads on its first reveal: the phone list, leaving Zen, or opening the rail (`sidebarShown` and `revealSidebarRail` in `web/src/appShellChrome.tsx`). `zen-rail-navigator` (native pointer, both widths) and `zen-rail-keyboard` in `web/src/world/HostsFilter.browser.tsx` cover it.
- Herdr TUI and herdr-core share projections; native operation support remains runtime-specific.
- Start with a feature's spec and adjacent notes from the capability index.
- Hover cards and tooltips share one placement rule (#2005): `web/src/world/hoverPlacement.ts` (`placeBeside`, `useHoverPlacement`) keeps each card fully inside the visible area (`web/src/world/visibleArea.ts`: the window less clipping stages, the top bar, the navigator and Zen's dock) and clear of open floating windows. A card stays on its usual side when it fits, otherwise flips to the side with the most room (below, left or right), then shifts along that edge. A card that can be bigger than the room (the reception board, place cards) is capped to the visible area in screen pixels, camera zoom included, and scrolls (`fitToArea`). It is re-placed when the camera moves, the window resizes or a floating window opens, moves or closes. Users: Town's reception board (`town/TownReceptionMarquee.tsx`), place cards (`town/townCardInView.ts`), peeks (`town/TownPeek.tsx`, `board/BoardPeek.tsx` on a desktop), the canvas callout (`OfficeCanvasCallout.tsx`), Town tooltips through `web/src/world/HoverTip.tsx` (runtime, warehouse, post, quest and fuel), Needs you's floating `AgentHoverCard.tsx` and the app-wide title tooltip (`web/src/components/GlobalTooltip.tsx`, which uses the same visible area, floating-window obstacles and observation; chrome holding its control is no cover). Tests: `web/src/world/hoverPlacement.test.ts` (the four screen edges, phone width, side panels, floating windows, the reception cap and the title tooltip).
- A host that is not connected shows one notice in every view, from World's published connection state ([host-connection-state](../../changes/host-connection-state/design.md), active): `web/src/world/hostConnection.ts` (state words, title, detail and the one-sentence form Find uses) and `web/src/world/HostConnectionNotice.tsx` ("Reconnecting…" with the next try, or "Can't reach <host>" with the reason, and Reconnect through `connections.reconnect_host`). It is used in the Town section strip and peek, the Board host list and peek, the profile and the agent window. Settings › Connections, the herdr-core cards and Integrations offer Reconnect on a host in `error` or `reconnecting` (`web/src/connectionProfiles.ts` `canTryNow`). Rare states for a try: add an SSH host at a reserved `.invalid` name in Settings › Connections.

**Code:**

- `web/src/*.{ts,tsx,css}`
- `web/src/components/`
- `web/src/store/`
- `web/src/styles/`
- `web/src/world/*.{ts,tsx,css}`
- `web/src/world/interaction/`
- `web/src/world/testing/`
- `web/src/world/devtools/`
- `web/src/world/bin/`
- `server/src/*.{ts,tsx}`
- `server/src/rpc/`
- `server/src/service/`
- `server/src/cli/`
- `server/src/utils/`
- `server/src/world/observability.ts`
- `web/src/world/officeObservability.test.ts`
- `server/src/world/snapshot.ts`
- `web/src/world/WorldFoundationApp.tsx`
- `web/src/world/WorldViewStage.tsx` (the memoized view under the agent windows)
- `web/src/world/worldObject.ts`
- `web/src/world/interaction/gesture.ts`

**Tests:**

- `web/src/world/WorldFoundationApp.test.ts`
- `web/src/world/worldObject.test.ts`
- `web/src/world/WorldTerminalHandoff.*.test.ts`
- `web/src/world/RenderIsolation.browser.test.ts` (an agent window opening or streaming renders only the window; `web/src/world/testing/renderProbe.ts` counts committed renders)

**Pitfalls:**

- A view selection or filter is not permission to operate a runtime.
- Cached topology cannot establish absence or authorize commands.
- Keep one terminal owner and one browser transport across view transitions.
- An agent window's own state stays out of the view stage's props: pass the view stable callbacks and values that keep their identity while what the view shows is unchanged, and keep shared hooks a view calls from following window state it does not show (`web/src/systemBack.ts`: only an open stacked layer follows an agent window's desktop Back) (#634).
- CLI operations belong to their feature notes; there is no separate shell CLI.
- Shared shell, RPC/state and reusable components use the broad owners above; focused notes retain feature entry points.

## Usage reference

# Herdr World overview

A Web/PWA client for the **Herdr TUI**, **herdr-core**, or both.
[Install it](../../../README.md#quick-start) or follow the [tutorial](../../../docs/TUTORIAL.md).

## Visual control plane

Town, Board, Desk and Spaces are World's views. Office, Tree and Graph have been
retired: `/office` opens Town, and `/graph` and `/tree` open Board. Board and
these redirects are included in [0.2.6](../../../docs/releases/v0.2.6.md).

### Retired views and runtime boundaries

Office, Tree and Graph are retired. Bookmarks still work: `/office` opens Town,
and `/graph` and `/tree` open Board. The Inspector opening preference and Town's
calm motion keep their saved values; Office's room alignment and long-title
settings are gone. The optional Prometheus cost metrics now appear on the Town
board; Board's notes and strings do not depend on Prometheus.

World admits simultaneous qualified local and SSH contexts. Runtime replacement
retires only its own windows and pending work; whole-World disconnect or
authentication loss retires all old leases. Unacknowledged input and mutations
are never automatically replayed; refresh the exact target before retrying.
The responsive installable PWA is the mobile client.
