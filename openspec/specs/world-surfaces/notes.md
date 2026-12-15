# Shared surfaces notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Town, Board, Desk and Spaces share the shell, host filter and operational contexts.
- Desktop and phone use the same qualified selection and accessibility contracts.
- Spaces in Zen: on a desktop the navigator is a left-edge rail that slides open on hover or focus (`web/src/styles/layout/sidebar.css`), and the rail itself is a tab stop named Workspaces so the keyboard can open it before it has loaded (`web/src/appShellLayout.tsx`); on a phone Spaces' list is its own screen (`zenOnMobileList`). The navigator loads on its first reveal: the phone list, leaving Zen, or opening the rail (`sidebarShown` and `revealSidebarRail` in `web/src/appShellChrome.tsx`). `zen-rail-navigator` (native pointer, both widths) and `zen-rail-keyboard` in `web/src/world/HostsFilter.browser.tsx` cover it.
- Herdr TUI and herdr-core share projections; native operation support remains runtime-specific.
- Start with a feature's spec and adjacent notes from the capability index.

**Code:**

- `web/src/*.{ts,tsx,css}`
- `web/src/components/`
- `web/src/store/`
- `web/src/styles/`
- `web/src/world/*.{ts,tsx,css}`
- `web/src/world/interaction/`
- `web/src/world/testing/`
- `web/src/world/devtools/`
- `web/src/world/sharing/ShareTaskList.tsx` (the task list under a shared host, which loads only where one is shown: each task's line as World published it, with New task… and the changes this World's person may make, derived by `allowedShareTaskActions` in `shared/shareTaskRules.ts` from the published owner, offer, helpers and run and the published `me`, and only while the list is `ready`: Offer, Accept, Decline, Withdraw offer, Help and Remove (asks first); Offer lists the people the share's published tasks name (`shareTaskPeople`) and the person the share itself names (`shareMembers.ts` `recipientsOf`), and says why when there are none; each change is `world.command` `share_task` or `share_tasks` naming the container, generation and the revision shown (`shareTaskCommands.ts`), its reply read by `shareReply.ts`, refusals shown in the service's sentence, and a stored change is pending (`shareTaskPending.ts`, one store for every list in the browser) until World publishes it; the new-task form checks with `shared/shareTasks.ts` and `shared/shareRepository.ts`)
- `web/src/world/sharing/ShareDriveGuard.tsx` and `ShareDriveBar.tsx` (share-world 5.1/5.2: driving a shared container's terminal. Every place the browser shows a shared container's herdr-core terminal or agent asks `ShareDriveGuard` for a gate, `null` for any other host, which then renders and behaves exactly as before and loads nothing. For a shared container the gate comes from `shareDriveOf` in `shareDriveModel.ts`, read from `share_tasks`, `share_drivers` (parsed with `parseWorldShareDrivers` only once the controls load, `shareDriveLoaded.ts`, a chunk outside startup) and the published `me`: who drives, whether this person may type, why not in words, and the changes offered, found by probing the service's rules with `allowedShareDriverActions` in `shared/shareDriverRules.ts` as `allowedShareTaskActions` does. The bar shows who drives and, as the rules allow, Drive, Release and, for an agent's owner, Agree (a named person from those the share names, with Prompts and Approvals) and Withdraw agreement; each is `world.command` on `share_driver` with the revision shown (`shareDriveCommands.ts`), pending in words until World publishes it (`sharePending.ts`, one store per kind of change, also behind `shareTaskPending.ts`; `shareCommand.ts` sends and `shareReply.ts` reads both kinds of reply), and a refusal is the service's own sentence. While the gate is not driving, the view stays readable and its input is replaced by the bar with the reason: Chat (`components/AgentChat.tsx`, desktop and phone: composer, Esc, menu keys, question answers and the trust choice), the Needs You card's answers (`world/NeedsYouItem.tsx`), the Inspector Terminal tab (`world/CoreTerminalWatch.tsx` through `world/coreInspectorTerminal.tsx`: xterm takes no keys, the phone composer is not shown, a key typed before the gate settled says it was not sent) and the room's float shell (`components/FloatShellOverlay.tsx`). Ranger has no browser input into a shared terminal: its sends into one meet the same service check and its reply carries the sentence. While the controls load, or if they cannot, the gate does not let a view type)
- `web/src/world/sharing/ShareMark.tsx` (the "Shared · access mode" mark every host list shows beside a shared container's host; its tooltip says who shares with whom and "trusted teammates only" for a shared account; the share is World's published `host_grouping` `share`, `shared/hostShare.ts`; its styles and the navigator's layout for it are `ShareMark.css`, the only sharing CSS at startup: the dialogs' `ShareDialog.css` loads with the lazy panel, and `scripts/check-web-assets.mjs` `startupStyleLeaks` fails a build whose startup CSS carries `.share-dialog`)
- Sharing on or off (share-world D16): World's `ui.sharing` setting, off until turned on, read through `web/src/world/sharingSetting.ts` (provided by `installShareSettingControls` in `world/worldCommands.ts`, changed only by a setting `world.command`), shown in Settings as "Share containers with people" (`world/containerEngine.settings.tsx`). While off, `components/IntegrationsSettings.tsx` never mounts the shared containers panel: All lists no Containers group without engine rows, and the Containers tab shows one line and Turn on sharing. The panel (`SharedContainersPanel.tsx`, `useSharedContainers.ts`, both with server snapshots) mounts only on the Containers tab, shows Looking for Docker and Podman… on its first read, Try again after a failed one, and one line with look again when no engine is ready (Accept an invitation stays). `integrations.vault` opens Integrations at its Vault tab.
- `web/src/world/sharing/useModalDialog.ts` (every share dialog's frame behaviour, through `ShareModal.tsx` and the container dialogs: Escape closes only the topmost share dialog (`openModal`, `isTopModal`, `modalOpen` in `components/dialogFocus.ts`; `settings/SettingsHome.tsx` leaves Escape to it), Tab and Shift+Tab wrap inside it (`trapDialogTab`), `focusDialogElement`'s retries stop once the person moved into the dialog, and closing returns focus to the opener while it is still connected)
- `web/src/world/sharing/SharesSection.tsx` (share-world 4.2a and 7.3: Integrations → Containers, below the containers, "Shares with people": Invite a person… (`InviteDialog.tsx`: what the person may do, one checkbox per permission, each with one plain sentence, off except See the share and Answer questions, where the two that drive can't be ticked without Open the container and go when it goes (`mayTick`, `toggled`); then the one-time invitation link once (`InvitationView.tsx`) with Copy, saying it works once for 24 hours, that the sharer passes it on themselves and still allows the World that opens it, and that the connection may pass through n0's public relay, end-to-end encrypted; Invite again on a share nobody joined makes a new link (`invite_again`), and a waiting World shows its person and fingerprints with Allow and Deny (`ShareItem.tsx`)); Accept an invitation… (`AcceptDialog.tsx`: the opened or pasted `hw2.…` link, the sharer's World by fingerprint and the container's network); the list of shares (`ShareItem.tsx`, `sharesModel.ts`: role, person, state and permissions as World published them in `shares`, and how many older revoked shares World keeps outside the snapshot, `sharesOlderRevoked`); Permissions… (`ScopesDialog.tsx`) and Revoke… (`RevokeDialog.tsx`: stop the container and keep its workspace, or remove it, which asks its own confirmation again after any change of mind; the note that pulled copies cannot be recalled is always shown, then the service's account of what happened to the container); on a share someone else made, Add login key… or Change key… and Leave…, and Remove… (`LeaveDialog.tsx`) once its sharer ended it while its host is still here. What the service says after a change (the other World couldn't be told, programs run on) is read in `ShareOutcome.tsx` before the dialog closes (`useShareChange.ts`, behind Permissions, Revoke, Leave and Remove). A share accepted without Open the container adds no host, and its row says the sharer has not let this person open it. The permission list is `SHARE_SCOPES` through `ScopeFields.tsx`; the words are the exhaustive `Record<ShareScope, …>` in `shareScopeWords.ts`, so a new scope does not compile until it has its words. Invite offers only the targets World's service publishes as `share_invite` (a running container this World started, connected now and not shared or still holding what someone shut out started), each with its connection, runtime generation and container id; the dialog sends that target and refuses to send one World no longer publishes. Status and what a row offers come from `shareStatus` and `shareActions` in `shared/shareGrants.ts`, the same words `herdr-world ls` prints; container states use `SHARE_CONTAINER_STATE_LABELS` from `shared/shareContainers.ts`. Each change is `world.command` `shares` (create, accept) or `share` (scopes, revoke, login_key, leave) with the revision shown (`shareGrantCommands.ts`, pending in `shareGrantPending.ts`, the reply read by `shareReply.ts`, `shareCommand.ts` `sendShare`), a refusal shown in the service's own sentence, including Tailscale missing or signed out, and `ShareModal.tsx` is the one frame of these dialogs; checks in `shareGrantForm.ts` use `parseLogin` and `parseScopes` from `shared/shareGrants.ts`. On a phone the panel's rows put their buttons under their words (`SharePeople.css`).
- `web/src/world/sharing/ShareRunDialog.tsx` (share-world 2.6 and D5: on a task row the person may run, Start agent (the owner) or Help with this (a helper who chose to help), from `taskRunOf` in `shareRunModel.ts`, which probes the same `claim_run` rule the service applies; the dialog offers only the harnesses World's list marks supported in a shared container (`useRunHarnesses.ts`, the same `world.containers.list`), a prompt made from the task's title and description, and the container's room; if this person's Vault has no token for the harness (`useHarnessToken.ts`) Start is off and Open Vault is offered (`integrations.vault`); the run goes only to the container generation the dialog opened on and the room the person chose: a restarted container asks for Use the restarted container, a room that went asks for another, a task no longer listed sends nothing, the prompt is kept; while the start is on its way the dialog cannot be dismissed, so a failed or uncertain reply is read; Remove in `ShareTaskList.tsx` likewise sends nothing when the generation or task changed since it was chosen; and the service's own refusal (no token, another run going, a harness that cannot run there) is shown as it says it and the token is read again; the start is `world.launch` (the one launch route, which `world.core.launch` serves for a core host) with `share_task` and `help` built by `launchParams` in `world/agentProfiles.ts` (`shareRunCommands.ts`, reply read by `shareRunReply.ts`), the task shows Starting… until World publishes the claim, who runs it is the task line's "running:", and Open terminal on the row opens the run's terminal in the navigator when the navigator lists it. A first handover's recipient list also takes the people a share names (`shareMembers.ts`, one function; `shareTaskRowsModel.ts` `recipientsOf`)). `ShareScreens.browser.tsx` and `ShareScreens.quick.browser.test.ts` open each of these screens, Chat and a terminal with a shared gate in a real browser at desktop and phone width on synthetic data (`SHARE_SCREENS_CAPTURES=<folder>` also saves screenshots).
- `web/src/world/sharing/` (Settings → Integrations → Containers (the Share… dialog lists which agents can run now and, under "Agents that can't run yet", each other harness as Planned or Not supported with the service's reason, `ShareDialogParts.tsx` `HarnessSupport`; above the protections, `ReachNote` says that programs inside have no network and what that costs): Build image with what it downloads, Cancel build and a failed build's last lines while the chosen engine lacks the image, the build's state as World published it in every window (`ImageBuild.tsx`, `imageBuildReply.ts`); the containers and kept volumes only as World published them in `share_containers`, "Looking at the container engines…" until it has, and the Share… dialog's Start sending the engine it showed (`publishedContainers.ts`, `ShareDialog.tsx`); the shared containers on this computer with Stop (Start on a stopped one, which starts that same container again) and Remove, the Share… dialog, and Copy in… on a running container (also offered right after a share starts): `CopyInDialog.tsx`, `CopyInParts.tsx`, `copyInForm.ts` take typed full paths and a branch name (no folder picker or branch list exists in the web app yet), send `world.containers.copy_in` through `containersClient.ts` `copyIn` with a 30 minute wait, and show each item's outcome in the service's words, retrying only the items not copied; replies parsed in `containersReply.ts`, rules from `shared/containerShare.ts`; Push… and Pull… on a running container (`UpdateDialog.tsx`, `UpdateStageView.tsx`, `UpdateChangeView.tsx`, `useUpdateFlow.ts`, `updateForm.ts`, replies parsed in `updateReply.ts`, one shared `replyReading.ts`): a person types the item (full local path and branch, or the container's folder or file name and a local place), `previewUpdate` sends `world.containers.push_preview` or `pull_preview` and shows the commits, changed files or sizes, line summary or refusal; only a `ready` preview offers "Push these changes" or "Pull these changes", which sends `push` or `pull` with the preview's own `expected` values, `user_action` and `confirmed`; when the service refuses because something moved, its sentence is shown with Preview again; the dialogs load with the panel, not with World's startup)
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
