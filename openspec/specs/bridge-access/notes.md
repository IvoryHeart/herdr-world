# bridge-access notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Service startup, private-network access, uploads and qualified RPC admission.

**Code:**

- `server/src/http/local-world.ts` verifies the configured leaf and loopback address for World, Shipyard, live connection edits and sibling asks. Use a certificate with the loopback IP or localhost in its subject alternative names. Wildcard binds use 127.0.0.1 or ::1. Set `HERDR_WORLD_TLS_CERT` with an HTTPS `HERDR_WORLD_URL` override or a separate foreground listener. Redirects are refused. See `server/src/cli/local-world.test.ts`.

- Sign-in (#1895, change `world-easy-sign-in`): `server/src/http/sign-in.ts`
  (one-time links, pairing codes, device records, chosen password, audit),
  `server/src/http/sign-in-store.ts` (owner-only `sign-in.json`; devices of
  another session key wait in `paused` and return when that key does, so a
  stand-in key while the keychain is locked signs nobody out for good),
  `server/src/http/sign-in-http.ts` (`/api/sign-in/*` for signed-in browsers,
  `/api/sign-in/cli` for `herdr-world open`/`pair`; `startupBrowserUrl`, the
  one-time link `--open` opens),
  `server/src/http/sign-in-page.ts` (the sign-in page; with
  `HERDR_WORLD_PIN` it asks for the PIN first, code and password one tap away;
  a link pasted into an open tab signs in on `hashchange`; it shows the full
  path of `herdr-world` (`worldCommandPath`) for "command not found" and names
  `herdr-world auth show --reveal` where the recovery key is asked for;
  page script tests in `sign-in-page.test.ts`), `server/src/http/auth.ts`
  (`/api/login/link`, `/api/login/code`, device admission, `sessionLive` for
  open sockets; Secure cookies under native TLS or the host of an `https://`
  public origin),
  `server/src/service/listener.ts` (login routes pass admission first; `/ws`
  and IDE sockets re-check their session on each message and close with 4001,
  or 4003 when the browser's own session was renewed),
  `server/src/service/http-handlers.ts` (60-second device sweep on the injected
  scheduler), `server/src/service/network-listeners.ts` (the network switch's
  extra listeners and `createNetworkAccess`, its World setting),
  `shared/networkAccess.ts` (the `networkAccess` setting key and the published
  `network_access` shape), `server/src/cli/sign-in.ts` (`pair` names the host
  setting when no switch is offered), and in the browser
  `web/src/signIn.ts`, `web/src/components/AddDevice.tsx` (turning the switch
  off from a network page asks first; once that page loses World it shows the
  switch off and no code until it reconnects, `turnedOffHere`),
  `web/src/world/networkAccessControl.ts` (switch state from the replica,
  written through `setNetworkAccessThroughWorld` in
  `web/src/world/worldCommands.ts`) and
  `web/src/components/DevicesSettings.tsx` (**Settings → Add a device**,
  **Devices and password**; saving a password reconnects World and mounts the
  Menu again, so `keepSettingsAt` in `web/src/settings/links.ts` reopens the
  page and the confirmation carries over, tested in
  `DevicesSettings.dom.test.tsx`). Wrong codes stop that code after five
  tries (`redeemCode` returns `off`), never the address. Every browser sign-in or device change needs the
  `x-herdr-world-sign-in: 1` header; a password change signs every device out
  and renews the asking browser's cookie. The network switch is the only
  sign-in fact in `world.snapshot` (`network_access`), changed by a
  `world.command` and refused by history undo. Device lists and the password
  never enter `world.snapshot`: they are credentials, so agents' CLI cannot
  read them. Tests sit beside each file (`server/src/service/listener.test.ts`
  socket expiry, `server/src/service/http-handlers.test.ts` sweep,
  `server/src/http/auth-pin.test.ts` cross-site login); the switch's
  cross-view case is in `server/src/world/world-cross-view.test.ts`; two
  browsers pair and sign out in
  `server/src/service/sign-in.quick.browser.test.ts`.
- `server/src/herdr/cli.ts`
- `server/src/http/herdr-setup.test.ts`
- `server/src/verbs/registry.ts`
- `server/src/verbs/policy.test.ts` (browser RPC inventory; conservative source
  prefilter retains Unicode escapes and all call assertions within the existing
  timeout when unit files run concurrently). It also closes the browser's
  runtime tier (world-one-object 14.1): the browser sends no runtime-tier write,
  its terminal session (input, output stream, focus) is the `terminal` tier, and
  a production `web/src` call to a closed verb fails.
- `server/src/verbs/rpc.ts`: `closed(...)` declares a runtime-tier write no
  actor may send; the service still makes it on the runtime behind World's route.
  `terminal(...)` declares the browser's terminal session verbs (capability
  `terminal`, granted on a connection's own scope).
- `shared/worldActions.ts` and `server/src/service/rpc-dispatch.ts`: World's
  action route `world.act` (14.1). A view asks for a closed host action (close,
  split, move, resize, zoom; worktrees, Git, files, host settings, forwards,
  integrations, login, plugin actions, Board notes, session links) on the host's
  own connection and the generation it showed; the dispatcher refuses either
  missing, refuses an action whose parameters name no target entity
  (`WORLD_ACTION_TARGETS`: a room, tab, pane, path or key; host settings name
  the host), so a runtime never picks its focused one, then admits the action on the browser's behalf, records its outcome
  (`recordRuntimeChange`, `act <verb>`) and fences the host's next read. Names,
  order, creation and launch have their own World commands and no action form.
  Reads stay registered reads outside the catalog (Git history's
  `git.commit`/`git.commit_file` record no History and fence no read).
  The browser's param adapters (`web/src/agentWorktreeClient.ts`,
  `web/src/coreRecipient.ts`) apply to the action's own parameters; web fakes
  run actions as the route does through `web/src/testing/actingHost.ts`.
- `server/src/service/world-service.test.ts`
- `server/src/terminal/`
- `server/src/verbs/`
- `server/src/http/`
- `server/src/http/auth.ts`: per-World session cookie, legacy move, pruning, `safeReturnPath`
- `web/src/loginReturn.ts`: the app's own bounce to login keeps the page as `next`
- `server/src/http/static-files.ts`: built web files; `/assets/*` caching and
  precompressed variants (`shared/precompressedAssets.ts`, written by
  `scripts/precompress-assets.ts` from `web/vite.config.ts`)
- `server/src/index.ts`
- `web/src/bridgeHeartbeat.ts`, `web/src/serviceBusy.ts`: the page's
  heartbeat (one `bridge.ping` every 10 s). A ping unanswered for 6 s on an open
  socket marks World busy: the top bar says "World is busy" and the page keeps
  its socket, reads in flight and what it shows. Only a socket silent for 20 s,
  or no longer open, is reconnected (close 4000 "bridge heartbeat timed out");
  a resume after a freeze (`probeConnectionNow`) keeps the 6 s deadline. Each
  page reconnects after 1.5 s plus its own share of 2 s, so after a service
  restart the tabs' catch-up reads arrive spread out. A reconnect keeps the
  World, Desk and Chat it shows until the new reads land. Contract:
  `openspec/changes/world-busy-service-recovery/`.
- `web/src/latePing.ts`, `server/src/rpc/bridge.ts`: the `?latePing=<seconds>`
  testing switch (default 8, at most 30). The service answers the page's next
  heartbeat ping that much late, on its scheduler: over 6 s shows World is
  busy; over 20 s reconnects the page.
- `server/src/service/clients.ts`: each page socket's open and close log at
  info with its client id, and the close with its code and reason.
- `scripts/load/` (`bun run load:finishes`, recipe and results in
  `docs/load-finishes.md`): six tabs while 30 agents finish on an isolated
  runtime kit, recording each tab's largest reply, longest main-thread task,
  heartbeat delay, Chat read latency and World/Desk reads, and the service
  log's slow-socket closes, disconnects and busy lines. Under that load a
  page combines Desk change notices into one read in flight
  (`web/src/world/deskStateStore.ts`), and a revision renders only what it
  changed: the top bar's counts (`PresentedWorldStatus` in
  `web/src/features/setup/WorldStatus.tsx`), a view's command-box extension
  (`web/src/world/steadyCommandExtension.ts`), Town's toasts
  (`web/src/world/town/TownToasts.tsx`) and the greeting's cover check
  (`watchGreetingCover` in `web/src/world/townMasterGreeting.ts`). The page
  shell does not follow World's revisions itself: the parts that show World do
  (`web/src/world/foundationWorld.tsx`), the command box follows World only
  while it has a search (`web/src/components/commandFindPages.tsx`), and the
  Spaces windows re-render only on a topology change
  (`web/src/world/spacesTabWindowArrangementModel.ts`). Town keeps its placed
  layout while only statuses change (`sameTownInput` in
  `web/src/world/town/townInput.ts`) and its host size until it resizes
  (`web/src/world/town/townHostRect.ts`). The load run starts the finishes
  only after each tab drew its view (`scripts/load/finishes.ts`).

**Pitfalls:**

- Keep one browser origin; shell and transport operations need qualified authority.
- Login (`server/src/http/auth.ts`): the session cookie is `herdr_world_auth_<12 hex>`, a digest
  of the signing secret, because cookies ignore ports; a port name breaks when Worlds swap ports.
  It stops accidental clobbering only: a hostile service on another port of the host still sees
  every World cookie there, so real isolation needs a hostname per World.
  Its value is `<token>.h<hour>`: the unsigned hour only orders pruning. Fresh previews each add a
  cookie, and Bun answers 431 above ~16 KB of headers, so a World setting its cookie clears expired
  World cookies and keeps 48 live ones (~10 KB), least recently set first to go; fewer than 48
  are never touched, so a person switching between Worlds is never logged out by pruning. The
  first page load of an hour re-stamps it (on
  the page response, never a redirect, so a refused cookie cannot loop). Only the own name and
  the legacy `herdr_world_auth` (moved on the next page load) are accepted, so logout clears
  both. Unauthenticated page loads go to `/login?next=<path+query>`;
  `safeReturnPath` is the only validator (re-checks the parsed output: `/.//x` becomes `//x`);
  the app's own bounce (`web/src/loginReturn.ts`) only builds `next`. Explicit logout goes to a
  bare `/login`.
- Only content-hashed `/assets/*` may be cached long or served precompressed, and
  always `private`: assets sit behind login, so a shared cache must not keep them.
  Never compress a response that carries secrets or user data. Classify the
  canonical resolved path (`canonicalStaticPathname`), never the request's
  spelling: `/assets/..%2Findex.html` is the entry page, not an asset.
- `check-web-assets.mjs` budgets raw bytes; `.br`/`.gz` variants are reported
  beside it, not counted. Bun's `fetch` decodes by default: tests that read a
  compressed body pass `decompress: false`.
