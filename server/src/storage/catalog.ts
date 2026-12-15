import type { DataPaths } from "../config/data-paths";

export type CatalogEntry = {
  store:
    | "world.sqlite"
    | "assistant/tasks.sqlite"
    | "assistant/execution.sqlite"
    | "file"
    | "container volume"
    | "browser"
    | "memory";
  locations: readonly string[];
  meaning: string;
  feature: string;
  identity: string;
  role: "source" | "cache" | "derived";
  limit: string;
  code: string;
};

/** Declarative seam for feature-owned fact/record kinds; no registration,
 * persistence, migrations, pruning or synchronization happens here. Each
 * field names its one owner: `world` for a value World owns, `observed` for a
 * last-known value World keeps from `source` (a runtime or harness). When a
 * source takes a field over, this declaration changes once.
 */
export function declareData<T>(declaration: {
  feature: string;
  name: string;
  kind: "fact" | "record";
  owner: "world" | "observed";
  /** Where an observed value comes from. */
  source?: string;
  validate(body: unknown): T;
  limit: number | null;
  lifetime: "clear" | "drop" | "needs-home" | "native";
  syncScope: readonly string[];
}) {
  return declaration;
}

/** Current storage, including retained legacy state and existing limits.
 * Columns: store | locations | meaning | feature | identity | role | limit | code.
 * Browser keys omit browserStorage.ts's foundation-v2 prefix; * is a dynamic
 * family. connectionStorageKey additionally namespaces connection-owned keys.
 * These are descriptions, never runtime policies or automatic retention rules.
 */
const rows = `
world.sqlite|ledger_meta|Question/result revision and replay floor|questions|singleton|source|1|server/src/storage/world-schema.ts
world.sqlite|asks|Questions and saved answers; actor pane/tab/room captured at creation|questions|id|source|500 open; 20 per verified terminal|server/src/storage/world-schema.ts
world.sqlite|results|Agent task results; actor pane/tab/room captured at creation|results|id|source|1000|server/src/storage/world-schema.ts
world.sqlite|ledger_changes|Ledger change records, including World command records (room and setting changes) and share task changes, runs and driver changes (actor names the person and World); actor pane/tab/room captured at creation|questions|id|source|none — never trimmed automatically; the user clears it in History|server/src/storage/world-schema.ts
world.sqlite|outbox|Durable external-effect intents and recovery evidence|effects|id; unique kind + record_id|source|record lifetime; bounded admission|server/src/storage/world-schema.ts
world.sqlite|answer_attempts|Answer delivery attempts|effects|intent_id + attempt|source|intent lifetime|server/src/storage/world-schema.ts
world.sqlite|effect_decisions|Owner effect decisions|effects|seq|source|intent lifetime|server/src/storage/world-schema.ts
world.sqlite|replay_changes|Ordered reconnect replay window|effects|seq|derived|10000 rows / 24 hours (existing)|server/src/storage/world-schema.ts
world.sqlite|sqlite_sequence|SQLite AUTOINCREMENT high-water marks|storage|name|derived|one per AUTOINCREMENT table|server/src/storage/world-schema.ts
world.sqlite|imports|Completed legacy imports|storage|name|source|none — user decides|server/src/storage/world-schema.ts
world.sqlite|world_ids|Issued identities, never reused|identity|id|source|none — user decides|server/src/storage/world-ids.ts
world.sqlite|world_bindings|Evidence-backed World/runtime identity links, including each agent's seat|identity|id; record_id + slot|source|none — user decides|server/src/storage/world-bindings.ts
world.sqlite|entities|One row per World agent or place (a host, room or tab with its own colour or Town spot); ended_at marks the end, the row stays|agents|id (World ID, a-… or p-…)|source|none — never trimmed; the user decides|server/src/storage/agent-store.ts server/src/storage/place-store.ts
world.sqlite|facts|Agent and place fields, one row per field and item; each field's one owner is declared with declareData (agentFields, placeFields, copiedAgentFields, apartmentFields; desk.mark, resident and usage items link each old row to its agent by the row's own ID); Apartments' move-outs, summaries, reports, links and evictions are apartment items keyed by conversation (<harness>/<session>), and each session the census finds is an ended agent record; links longer than one value continue in <item>#1, <item>#2…; a herdr-core agent's turn (working, waiting, or finished and not reviewed) is its turn fact, so a service restart keeps it|agents|entity_id + field + item|source|4096 characters per value; none — never trimmed (Apartments lists every resident), except turn facts: deleted once reviewed, settled or replaced in the terminal, and past AGENT_TURN_LIMIT per connection the least recently changed go first|server/src/storage/agent-store.ts server/src/storage/place-store.ts server/src/storage/agent-copy-store.ts server/src/storage/apartments.ts server/src/storage/agent-turns.ts
world.sqlite|world_binding_legacy|Legacy Board capture identity mapping|identity|key|source|none — user decides|server/src/storage/legacy-bindings.ts
world.sqlite|world_binding_sync|Legacy Board binding synchronization marker|identity|singleton|source|1|server/src/storage/legacy-bindings.ts
world.sqlite|board_meta|Board revision and optional family flags|board|singleton|source|1|server/src/storage/world-board.ts
world.sqlite|board_notes|Sticky notes|board|key (note id)|source|500|server/src/storage/world-board.ts
world.sqlite|board_strings|Connections between cards|board|key (string id)|source|2000|server/src/storage/world-board.ts
world.sqlite|board_shapes|Canvas drawings|board|key (shape id)|source|BOARD_SHAPE_LIMITS|server/src/storage/world-board.ts
world.sqlite|board_elements|Canvas source links, images and text|board|key (element id)|source|BOARD_ELEMENT_LIMITS|server/src/storage/world-board.ts
world.sqlite|board_anchors board_offsets board_pinned board_folded|Canvas placement, pins and folds|board|key (native card/connection)|source|BOARD_LIMITS layout; 2000000-byte document|server/src/storage/world-board.ts
world.sqlite|board_colors|Host/workspace/tab colours; a closed tab's row stays hidden under ["closed", revision, key]|appearance|key (native card/host)|source|BOARD_LIMITS layout (closed rows outside it; never trimmed)|server/src/storage/world-board.ts
world.sqlite|board_appearance|Captured terminal appearance; a gone terminal's row stays hidden under ["closed", revision, key]|appearance|key (connection + kind + native id)|source|BOARD_LIMITS appearance (closed rows outside it; never trimmed)|server/src/storage/world-board.ts
world.sqlite|board_desk_pins|World's pin of each Herdr TUI tab and of every room (a core tab's pin is its herdr.pinned label) and Town's rank; a closed tab's pin stays hidden under ["closed", revision, key]|town|key (anchored tab or room card)|source|BOARD_LIMITS layout (closed rows outside it; never trimmed)|server/src/storage/world-board.ts
world.sqlite|board_room_pins|Town room spots|town|key (workspace)|source|BOARD_LIMITS layout|server/src/storage/world-board.ts
world.sqlite|board_interest board_group_interest|Agent/group mute and focus|interest|key (terminal/group)|source|BOARD_LIMITS interest|server/src/storage/world-board.ts
world.sqlite|board_spawns|Retained parent/child spawn captures|groups|key (position)|source|RELATION_LIMITS|server/src/storage/world-board.ts
world.sqlite|board_groups|Teams and groups|groups|key (group id)|source|RELATION_LIMITS|server/src/storage/world-board.ts
world.sqlite|board_group_changes|Recent group edits and attribution|groups|key (position)|source|128|server/src/storage/world-board.ts
world.sqlite|agent_profiles|Agent launch profiles; body names skills and mcp_servers (names only, never a server definition); upgrades refresh only the matching former factory Reviewer|profiles|id|source|64; 32 names per list|server/src/storage/world-profiles.ts
world.sqlite|profile_chimes profile_store_meta|Chime preferences and profile/master revisions|profiles|singleton|source|1 each|server/src/storage/world-profiles.ts
world.sqlite|profile_legacy_assignments|Pending old terminal/profile assignments|profiles|position|source|none — user decides|server/src/storage/world-profiles.ts
world.sqlite|profile_imported_connections|Completed runtime assignment imports|profiles|connection_id|source|none — user decides|server/src/storage/world-profiles.ts
world.sqlite|auto_sync_runs|Last workspace auto-sync run status|workspace-sync|key|source|none — user decides|server/src/storage/runtime-status.ts
world.sqlite|terminal_marks|Desk stop/open history and watchlist captures; a live mark's agent is a desk.mark fact on it|desk|id → binding_id|source|500 history; 40 opens; 128 watches; 768 KiB|server/src/storage/terminal-marks.ts
world.sqlite|retired_completion_reviews|Retired completion reviews archive|desk|id|source|4096; 64 MiB; 30 days (existing)|server/src/storage/legacy-review-migration.ts
world.sqlite|shares|Containers shared between two people's Worlds: the share id both hold, this World's role, container, access mode, generation, state and the sharer's peer port; no token, private key, address or host name|share-world|share uid|source|32 active shares; revoked shares keep their row; no automatic trimming|server/src/storage/share-store.ts
world.sqlite|grants|What the other person in a share may do: their Tailscale login, scopes, generation, state, their computer's Tailscale node id, their World's person, and the two public SSH keys of a login (theirs, without its comment and dropped at revoke, and the container's); never a private key|share-world|share uid + person|source|one live grant per share; no automatic trimming|server/src/storage/share-store.ts
container volume|herdr-world-share-<share-id>|Each shared container's workspace volume, a named volume of the container engine mounted at /workspace. It outlives the container: Remove keeps it (World then publishes it as kept with the command that removes it) so sharing the same name again finds the files. World writes in it only two state files and their lock files: state/share/tasks.json (at most 512 KiB) and state/share/drivers.json (at most 256 KiB), each beside its <name>.lock, written only as a whole file under an exclusive flock and only when the digest World read is still current (a conflict is re-read, never overwritten), and refused rather than cut when longer than its limit. World's shared-file pushes also take an empty lock file, state/herdr-shared-files.lock. Everything else in it (repositories at /workspace/<name>, task worktrees at /workspace/tasks, files at /workspace/shared, with a <name>.replaced-<id> copy kept only when someone edited a file in the container while a push replaced it) is written by the container's people and by the copy-in, pull and task commands they ask World for; World lists none of it and keeps no table or file of its own for it. It never holds the SSH host key, which has its own volume|share-world|share id (volume name herdr-world-share-<share-id>), one per share, per engine|source|tasks.json 512 KiB and drivers.json 256 KiB; the rest has no quota (neither engine's default volume driver takes one), so it grows with the work and can fill the sharer's disk; World never trims or deletes it. Disposal is the person's, once the container is removed: World lists the kept volume in Settings and the CLI with the command docker volume rm herdr-world-share-<share-id> (podman volume rm for Podman); there is no control that deletes it|server/src/containers/placement.ts server/src/share/state-file.ts server/src/share/tasks/file.ts server/src/share/drivers/file.ts shared/shareContainers.ts
world.sqlite|core_topology|Legacy core import, schema-2 app migration/provenance and checkout metadata|core|core_id|source|256 legacy rooms; 16384 import/provenance IDs per list; 512 KiB; no automatic trimming|server/src/storage/core-topology.ts
assistant/tasks.sqlite|tasks runs proposals requests|Ranger scheduling, runs, proposals and request idempotency|ranger|id (task/run/proposal/request)|source|32 MB state|server/src/assistant/task-storage.ts
assistant/execution.sqlite|durable_schema durable_metadata|SDK schema version and execution metadata|ranger|singleton|source|1 each|server/src/assistant/durable-storage.ts
assistant/execution.sqlite|record_ids|SDK issued durable record identities|ranger|record id|source|none — user decides|server/src/assistant/durable-storage.ts
assistant/execution.sqlite|conversations entries|SDK conversations and committed execution entries|ranger|conversation/entry id|source|none — user decides|server/src/assistant/durable-storage.ts
assistant/execution.sqlite|tasks submissions|SDK durable tasks and submissions|ranger|task/submission id|source|none — user decides|server/src/assistant/durable-storage.ts
assistant/execution.sqlite|documents document_revisions|SDK documents and revision history|ranger|document address/revision|source|none — user decides|server/src/assistant/durable-storage.ts
file|<data>/|Instance data-folder root|storage|resolved data root|source|none — user decides|server/src/config/data-paths.ts
file|settings.json|Configuration and roaming ui preferences; ui.agentOrder is Spaces' manual agent order and ui.containerEngine the container engine (docker or podman) chosen for shared containers and ui.sharing whether this World shares containers with people (off until turned on), each World's fact changed only by world.command; custom.world_sources.github.repos is work sources' list of repositories whose open issues GitHub lists; share_world_id is this World's random identity to the people it shares with, made when it first shares, never changed and in no settings answer|settings|repository/settings/ui key; share_world_id: one value; agentOrder: connection + pane id; containerEngine: one value; sharing: one value; github.repos: repository owner/name|source|none — user decides; agentOrder: 400 entries, a longer order is refused; containerEngine: docker or podman, anything else is refused; sharing: off or on, anything else is refused; github.repos: 20 repositories, a longer list is refused; share_world_id: 8 to 64 lowercase letters and digits|server/src/config/gui-settings.ts server/src/share/world-id.ts shared/worldAgentOrder.ts shared/containerEngine.ts shared/sharingSetting.ts server/src/sources/github.ts
file|connections.json|Offline-editable connection and host profiles; a shared container's core profile keeps only its engine, share id, access mode, this World's role, for the sharer the engine's full id of the container it was added for (container_id, so core commands and logins never reach a container made again under the name) and, for a recipient, the share uid (World derives its login route)|connections|immutable connection/host id|source|none — user decides; container_id is 12 to 64 hex digits and only on the sharer's own profile|server/src/connections/profiles.ts server/src/connections/container-profile.ts
file|boards/board.json|Retained pre-SQLite Board input|board|legacy document|source|none — user decides|server/src/storage/board-import.ts
file|boards/world-ledger.json|Retained legacy asks/results input; hash-change imports|questions|legacy record id|source|none — user decides|server/src/storage/world-import.ts
file|agent-profiles.json|Retained pre-SQLite profiles input|profiles|profile id|source|none — user decides|server/src/storage/profile-import.ts
file|web-push.json|Private VAPID keys and push devices/preferences|notifications|device endpoint|source|none — user decides|server/src/notifications/web-push.ts
file|source-secrets*.json|Private integration credentials: the Jira token and each harness token for shared runs with its kind|integrations|secret name|source|8 KiB file; each token at most 1 KiB; a save that would pass the file limit, or that would replace an unreadable file, is refused and nothing is trimmed; user decides|server/src/integrations/vault.ts
container volume|herdr-world-share-<share-id>.key|The SSH host key pair of one shared container: a separate named volume of the Docker or Podman that runs it, not the workspace volume and not in World's data folder; only the container's root can open it, World reads its public half and never the private one|world-sharing|engine + share id (volume name herdr-world-share-<share-id>.key), one per share, per engine|source|one key pair per shared container. Start removes a key left from an earlier container before it makes a new one, and refuses to start when the engine keeps it for any reason but a container still using it. Remove removes it with the container; a stop keeps it. When the container is removed but the engine keeps the key (partial removal), World says so, drops the share's host and publishes the kept volume with docker volume rm herdr-world-share-<share-id>.key (podman for Podman); the next Start tries to remove it again. A failed or restarted World leaves it to that next Start|server/src/containers/share-container.ts server/src/containers/placement.ts shared/shareContainers.ts
file|session-secret.json|Private session signing secret|auth|instance|source|1|server/src/config/session-secret.ts
file|auth-token|Private CLI authentication token|auth|instance|source|1|server/src/config/auth-token.ts
file|instances/*.json|Expiring cross-instance discovery reports|shipyard|hash of data root|cache|SHIPYARD_LIMITS; expiring|server/src/shipyard/instances.ts
file|instance.lock instance.lock.claim/ connections.json.ownership.sqlite|Listener/registry ownership locks (no domain tables)|connections|data root / registry inode|derived|1 per owner|server/src/connections/registry-ownership.ts
file|world.sqlite world.sqlite-*|World database and SQLite journal sidecars|storage|instance|source|none — user decides|server/src/storage/world-storage.ts
file|usage-activity.json|Per-agent/day observed activity and run links; each analytics agent key gains a usage fact on its agent|usage|analytics agent digest + day|source|8192 rows; 4 MiB|server/src/usage/activity.ts
file|ide.json|IDE provider choices, accepted terms/trust and the list of IDE servers this World started|code|provider id; server id + connection id|source|256 servers; until Stop, host shows gone or forgotten|server/src/ide/settings.ts
file|ide/servers/* ide/forwards/*.sock|Private per-server IDE folders (record, token, log, socket) and SSH socket forwards|code|server id|derived|4 running servers; a folder stays until the next start or Stop|server/src/ide/instances.ts server/src/ide/host.ts
file|assistant/ assistant/state.json assistant/sessions/* assistant/tasks/*/runs/*|Ranger state, chat transcripts and run artifacts|ranger|session/task/run UUID|source|none — user decides|server/src/assistant/service.ts
file|assistant/auth.json assistant/models.json|Private Ranger provider credentials and model configuration|ranger|provider|source|none — user decides|server/src/assistant/pi-driver.ts
file|assistant/tasks.sqlite assistant/tasks.sqlite-*|Ranger task database and journal sidecars|ranger|instance|source|32 MB state|server/src/assistant/task-storage.ts
file|assistant/durable/*/execution.sqlite assistant/durable/*/execution.sqlite-* assistant/durable/*.lock/|Ranger SDK durable execution store, sidecars and ownership lock|ranger|durable execution UUID|source|none — user decides|server/src/assistant/durable-storage.ts
file|*.sqlite-import.bak *.runtime-status-import.bak world.sqlite.v*.bak|Exact import backups and pre-upgrade VACUUM INTO snapshots; the release a snapshot came from names it when it refuses the newer schema|storage|content hash / schema version + snapshot id|source|none — user decides|server/src/storage/world-schema.ts
file|agent-profiles.json.before-terminal-settings connections.json.bak-*|Retained manual/upgrade configuration backups|storage|original file + backup suffix|source|none — user decides|server/src/config/data-paths.ts
file|<config>/integrations/*.disabled herdr-world.env|Integration opt-outs and installed service environment|installation|integration id / environment key|source|none — user decides|server/src/cli/integration-preferences.ts
browser|herdr_world_auth_* herdr_world_auth|Signed login session cookie, one per World; the legacy shared name is read once and moved|auth|host + digest of session-secret.json; signed by it|source|one per World; 30-day Max-Age; a login clears expired World cookies and keeps 48 live other ones, least recently set go first|server/src/http/auth.ts
browser|agentChatVimKeys|Vim editing preference for agent chats|pane-chat|World origin + browser profile|source|one boolean; browser quota|web/src/composerVim.ts
browser|paneViewDefault|Default terminal or chat presentation|pane-chat|World origin + browser profile|source|one terminal/chat value|web/src/paneView.ts
browser|paneViews|Remembered explicit terminal or chat choices|pane-chat|World origin + browser profile + connection id + pane id|source|200 most recent choices; existing presentation preference limit|web/src/paneView.ts
browser|terminalSubmitKeys.v1|Non-default terminal submit key per agent kind|pane-chat|World origin + browser profile + agent kind|source|one map; browser quota; Enter entries removed|web/src/terminalSubmitKey.ts
browser|tabPins.v1|Legacy Spaces tab pins: uploaded once through World, then removed (web/src/world/worldPins.ts)|spaces|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/tabPins.ts
browser|workspacePins.v1 agentOrder.v1 agentListPreferences.v1 agentListScope workspaceAgentLayout collapsedWorktreeGroups.v1|Navigator order, grouping and folds; workspacePins.v1 is legacy room pins and agentOrder.v1 the legacy agent order, each uploaded once through World, then removed|spaces|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/agentOrder.ts web/src/workspacePins.ts web/src/workspaceTreeCollapse.ts web/src/components/WorkspaceTree.tsx
browser|agentLaunchCommand.v1:*|Per-agent-kind launch commands|profiles|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/agentLauncher.ts
browser|customTerminalThemes.v1 terminalThemeSelection.v1|Custom themes and theme selection|appearance|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/terminalThemes.ts
browser|officePreferences:v1|Town behavior, quiet time and presentation settings|town|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/officePreferences.ts
browser|townReception.v1 keyboardShortcuts.v1 keyboardShortcuts.pending.v1 keyboardShortcuts.serverSeen.v1|Roaming preference caches and pending shortcut edits|settings|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|cache|one value per key; browser quota|web/src/shortcutPreferences.ts web/src/world/town/townReceptionSetting.ts
browser|taskNotificationPreferences taskNotificationsEnabled taskNotificationTransport chimeDevice|Device notification preferences and sound opt-in|notifications|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/store/notifications.ts web/src/chimes/chimeCenter.ts
browser|herdr-world.board.unsaved:* workspaceAnnotations:v1:*|Unsent note/comment drafts|drafts|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|browser quota; annotations: 200 per scope|web/src/world/board/boardDrafts.ts web/src/annotations.ts
browser|herdr-world-chimes|Service worker copy of Sounds off on this device, so push notifications stay silent while no World page is open|notifications|World origin + browser profile|cache|one entry; browser quota|web/public/task-notifications-sw.js
browser|focusChimed focusRecapDismissed|Last chimed and dismissed focus session|focus|World origin + browser profile; session id|source|one session id per key; browser quota|web/src/world/focus.ts
browser|focusTest|Testing-only short focus choice|focus|World origin + browser tab|source|one flag; tab lifetime|web/src/world/focusTest.ts
browser|presence.lastSeen.v1 presence.return.v1 presence.dismissedUpTo.v1|Device last sighting and return recap|presence|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/presence.ts
browser|worldHostsFilter.v1 lastConnection connectionPaused connectionStorageStartupCopy:v1 layoutPreferences.v1|Device host selection, connection and layout preferences|shell|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/hostsFilter.ts web/src/store/lastConnection.ts web/src/connectionStorage.ts web/src/layoutPreferences.ts
browser|theme accentColor uiScale terminalFontFamily terminalFontScale chatTextScale blackBackground zenMode zenMode.*|Device theme, font, scale and distraction settings|appearance|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/appSettings.tsx web/src/appShellState.ts web/src/appLayoutControls.ts web/src/appearance.ts web/src/textScales.ts
browser|terminalInputMode.v1 terminalOptionAsMeta.v1 mobileControlsPlacement speechPreferences mobileTerminalShortcuts.v1 mobileTerminalShortcuts.v2 mobileTerminalSideShortcuts.v1|Terminal, speech and mobile input settings (including legacy shortcut keys)|terminal|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/terminalInputMode.ts web/src/terminalOptionKey.ts web/src/mobileControlsPlacement.ts web/src/speechPreferences.ts web/src/mobileTerminalShortcuts.ts
browser|automaticUpdateChecksEnabled pendingUpdateReloadVersion pendingHerdrUpgrade notifiedUpdateVersion:* update-notifications/versions|Update preferences, pending installs and cross-window IndexedDB announcement claims|updates|device + version|source|none — user decides|web/src/store/updates.ts web/src/updateNotifications.ts
browser|help.seen|Last offered help release|help|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/help/whatsNew.ts
browser|townLens townDaylight.v1 townWeather.v1 townSection.v1|Town lens, daylight, weather and last-used host section per building presentation|town|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/town/townLensStore.ts web/src/world/town/townDaylight.ts web/src/world/town/townWeather.ts web/src/world/town/townSections.ts
browser|herdr-world.board.appearance herdr-world.board.pulses herdr-world.board.move-no-ask|Board canvas appearance, activity pulses and move confirmation|board|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/board/boardAppearance.ts web/src/world/board/boardPulses.ts web/src/world/BoardView.tsx
browser|code.project code.rail code.loaded|Code view chosen project, rail open state and workbenches this tab loaded (sessionStorage)|code|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; code.loaded 16 ids|web/src/world/code/CodeView.tsx web/src/world/code/keptWorkbenches.tsx
browser|needsYou.open.v1 desk.mode.v1|Needs-you expansion and Desk mode (sessionStorage)|desk|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/needsYou.ts web/src/world/DeskView.tsx
browser|worldFloatingTerminalGeometry:v1 worldFloatingTerminalDock:v1 worldWindowFitWidth:v1|Floating window size, position, dock and fit width|windows|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/floatingTerminalPreferences.ts
browser|workspaceInspector:* workspaceInspectorFile:* fileExplorerWorkspaceId fileExplorerShowHidden:* filePreview diffViewerWorkspaceId diffViewerBase:* diffViewerScope diffViewerScope:* diffViewerSelected:* diffViewMode desktopDiffWrap mobileDiffWrap agentHistoryView sidebarWidth annotationPanelMode assistantPanelMode|Inspector navigation, resource selection, diff and shell presentation|inspector|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/workspaceResource.ts web/src/connectionStorage.ts web/src/components/DiffViewerPanel.tsx web/src/components/DiffContentView.tsx web/src/appSettings.tsx web/src/appShellState.ts web/src/appLayoutControls.ts web/src/appPanelActions.ts
browser|worldShipyardRepo.v1 worldShipyardManual.v1|Shipyard selected repository and manual repository choices|shipyard|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/world/shipyard/shipyardStore.ts
browser|debugLatency herdr-world.*.trace herdr:lazy-chunk-reload:*|Device diagnostics and session chunk-reload guard|diagnostics|World origin + browser profile (+ tab for sessionStorage); connection/resource suffix where shown|source|one value per key; browser quota|web/src/latencyDebug.ts web/src/world/devtools/trace.ts web/src/lazyWithReload.ts
memory|server/src/features/presence/clock.ts#OwnerPresenceClock|Owner last sighting across devices|presence|instance|source|1 timestamp|server/src/features/presence/clock.ts
memory|server/src/share/broker/runs.ts#createRunBrokers|Each shared run's way to its model while the run goes on: its placeholder, its relay in the container, its request count and the bodies of calls going on; the credential is read from the Vault for each call and kept nowhere else|world-sharing|connection id + generation + terminal|derived|4 runs per container; per run 8 calls at once, 2000 calls in all, 32 MiB per body and 64 MiB of unfinished ones; gone when the run, the share, the connection or World ends|server/src/share/broker/runs.ts server/src/share/broker/broker.ts
memory|server/src/share/drivers/watch.ts#ShareDriverWatch server/src/share/drivers/holds.ts#DriveHolds|Each shared container's drivers file (who drives each terminal, agreements) as last read, published as share_drivers, and the locks this World holds; the file itself is owned by the container, not World|world-sharing|connection id + generation + terminal|cache|one per shared container; 64 terminals and 256 KiB each; re-read every 20 seconds, two reads at a time|server/src/share/drivers/watch.ts server/src/share/drivers/holds.ts
memory|server/src/share/tasks/watch.ts#ShareTaskWatch|Each shared container's tasks file (tasks, owners, offers, helpers and runs) as last read, published as share_tasks; the file itself is owned by the container, not World|world-sharing|connection id + generation|cache|one per shared container; 64 tasks and 512 KiB each; re-read every 20 seconds, two reads at a time|server/src/share/tasks/watch.ts
memory|server/src/shipyard/instances.ts#ShipyardInstances server/src/shipyard/projects.ts#ShipyardProjects server/src/shipyard/service.ts#ShipyardService|Local-instance discovery and repository/release observations|shipyard|data-root hash / connection + generation / repository|cache|SHIPYARD_LIMITS; expiring caches|server/src/shipyard/instances.ts server/src/shipyard/projects.ts server/src/shipyard/service.ts
memory|server/src/world/agent-activity-cache.ts#AgentActivityCache server/src/world/observation-v1.ts#WorldObservation server/src/world/snapshot.ts#WorldSnapshotService server/src/world/snapshot-invalidation.ts#HostInvalidations|Qualified observed runtime topology, agent activity and subscription recovery fences|world-model|connection + generation + native id|cache|512 workspaces; 2048 tabs; 4096 panes/agents; activity cache 5 seconds; epoch/activity counters and at most one generation-scoped recovery barrier per configured connection, pruned on removal|server/src/world/agent-activity-cache.ts server/src/world/observation-v1.ts server/src/world/snapshot.ts server/src/world/snapshot-invalidation.ts
memory|server/src/world/apartment-census.ts#ApartmentCensus server/src/world/apartments.ts#WorldApartments|Harness census and live retirement observations|apartments|connection + generation + session|cache|apartment census bounds; active hosts|server/src/world/apartment-census.ts server/src/world/apartments.ts
memory|server/src/world/bin.ts#WorldBinRegistry|Reversible Bin holding (each entry's Town drop stop as a building corner), bus schedule and recent outcomes|bin|service epoch + entry id|source|64 entries; 12 outcomes; lost on service restart|server/src/world/bin.ts
memory|server/src/world/board-store.ts#BoardStore server/src/world/persistent-terminal-marks.ts#PersistentTerminalMarks server/src/world/world-ledger.ts#WorldLedger|Acknowledged Board, ledger and mark read state (legacy standalone ports can own JSON)|storage|document revision / record id|cache|same limits as durable families|server/src/world/board-store.ts server/src/world/persistent-terminal-marks.ts server/src/world/world-ledger.ts
memory|server/src/world/harness-watch.ts#HarnessWatch|Each host's harnesses (harness readiness, skill folder names and sources, MCP server names, transports, scopes and states) as last read, published as harnesses|creation-profiles|connection id + generation|cache|one per published connection; 8 harnesses, 200 skills and 64 servers each; re-read every 5 minutes, two reads at a time|server/src/world/harness-watch.ts
memory|server/src/world/memory-watch.ts#MemoryWatch|Each host's Library shelves (memory file count and file names) as last read, published as the Library's section counts|town|connection id + generation|cache|one per published connection; 100 names each; re-read every 5 minutes, two reads at a time|server/src/world/memory-watch.ts
memory|server/src/world/commands.ts#WorldCommands|World commands in progress and recently settled outcomes (each also recorded in ledger_changes)|world-model|command id|cache|64 published; settled outcomes 60 seconds|server/src/world/commands.ts
memory|server/src/world/desk-state.ts#WorldDeskRegistry server/src/world/watchlist.ts#WorldWatchlistRegistry|Current Desk/watchlist projections of durable captures and runtime observations|desk|connection + generation + terminal + occupant|derived|500 Desk history; 128 watches; 768 KiB|server/src/world/desk-state.ts server/src/world/watchlist.ts
memory|server/src/world/desk-read-queues.ts#DeskReadQueues server/src/world/desk-watches.ts#DeskWatches web/src/world/handoffs.ts#DeskReadQueues|View subscriptions and pending reads|desk|socket + qualified terminal + read kind|source|16 screens / 40 receipts; subscription lifetime|server/src/world/desk-read-queues.ts server/src/world/desk-watches.ts web/src/world/handoffs.ts
memory|server/src/world/world-finishes.ts#WorldFinishes|When the service saw each agent's turn end or start waiting on either runtime, and review marks of finishes Desk has no stop for (published in finished and needs_you)|world-model|connection + generation + terminal + occupant|derived|DESK_OBSERVATION_LIMIT entries; herdr-core turns are saved as agent turn facts and read back after a restart, Herdr TUI ones are lost|server/src/world/world-finishes.ts server/src/features/desk/service.ts
memory|server/src/world/field-claims.ts#FieldClaims|Source-owned claims; silence does not retract|identity|source + field|source|one claim per source/channel|server/src/world/field-claims.ts
memory|server/src/world/host-watch.ts#HostWatch|World's host re-read schedule while a browser is connected|world-model|service|derived|one timer; one read in flight|server/src/world/host-watch.ts
memory|server/src/world/pull-request-watch.ts#PullRequestWatch|Each room's last pull request found and when it was looked up (published as pull_requests)|world-model|connection id + generation + workspace id + branch|cache|one per published room (4,096); four lookups at a time|server/src/world/pull-request-watch.ts
memory|server/src/world/observability.ts#OfficeObservabilityService|Runtime/session activity observations|usage|connection + generation + session|cache|live observation bounds|server/src/world/observability.ts
memory|web/src/world/agentQuests.ts#AgentDeskReader web/src/world/agentQuests.ts#AgentQuestReads web/src/world/apartments/apartmentsStore.ts#WorldApartmentsStore web/src/world/bin/binStore.ts#WorldBinStore web/src/world/board/boardDocument.ts#BoardDocumentStore web/src/world/deskStateStore.ts#WorldDeskStore web/src/world/runtimeStore.ts#WorldRuntimeStore web/src/world/usage/usageStore.ts#ServiceUsageRead web/src/world/usage/usageStore.ts#UsageAnalyticsStore web/src/world/watchlistStore.ts#WorldWatchlistStore web/src/world/worldAnswerDeliveries.ts#WorldAnswerDeliveriesStore web/src/world/worldAsks.ts#WorldAsksStore web/src/world/worldHistory.ts#WorldHistoryStore|Browser subscriptions and acknowledged server model projections|world-model|connection/generation + record/document revision|cache|server family limits; active browser subscriptions|web/src/world/agentQuests.ts web/src/world/apartments/apartmentsStore.ts web/src/world/bin/binStore.ts web/src/world/board/boardDocument.ts web/src/world/deskStateStore.ts web/src/world/runtimeStore.ts web/src/world/usage/usageStore.ts web/src/world/watchlistStore.ts web/src/world/worldAnswerDeliveries.ts web/src/world/worldAsks.ts web/src/world/worldHistory.ts
memory|web/src/world/coreShared.ts#CoreSeenSharer web/src/world/deskWatchClient.ts#DeskWatchClient web/src/world/drawReadiness.ts#DrawReadiness|Browser read/watch ownership and first-draw readiness|world-model|page + socket + qualified terminal|derived|active view/watch limits|web/src/world/coreShared.ts web/src/world/deskWatchClient.ts web/src/world/drawReadiness.ts
memory|web/src/world/presence.ts#OwnerPresence|Device return recap and opened/dismissed state|presence|device + away window|source|one return window|web/src/world/presence.ts
memory|web/src/world/town/townCloseup.ts#createTownFrameCache|Page-only close-up agent frames, textures and portraits|presentation|look + pose + direction + frame + blink|derived|256 frames and textures, 128 portraits, least recently used first; renderer textures go 120 ticks after last shown and all below desk level; page lifetime|web/src/world/town/townCloseup.ts web/src/world/town/townRendererCloseup.ts
memory|web/src/world/town/townJoinSeats.ts#TownJoinSeats|Page-only team-join seat placement|town|room + desk key + shape/order witness|source|30 second pending join; page lifetime|web/src/world/town/townJoinSeats.ts
memory|web/src/world/board/boardPlacement.ts#RectIndex web/src/world/town/TownEdgeLayer.tsx#TownEdgeArrowStore web/src/world/town/TownInPlaceLayer.tsx#TownInPlaceController web/src/world/town/townInPlace.ts#TownInPlaceMotion web/src/world/town/townInPlace.ts#TownInPlaceState web/src/world/town/scene/townHud.ts#TownHud web/src/world/town/scene/townInteraction.ts#TownInteraction web/src/world/town/scene/townScene.ts#TownScene web/src/world/town/scene/townSceneCamera.ts#TownSceneCamera web/src/world/town/scene/townSceneDiff.ts#TownSceneDiff web/src/world/town/townActors.ts#TownActors web/src/world/town/townAmbient.ts#TownAmbient web/src/world/town/townArrivals.ts#TownArrivals web/src/world/town/townBoardPlacement.ts#TownBoardPlacement web/src/world/town/townBuildingLayers.ts#TownBuildingLayers web/src/world/town/townBuildingSigns.ts#TownBuildingSigns web/src/world/town/townCamera.ts#TownCamera web/src/world/town/townHostRect.ts#TownHostRect web/src/world/town/townWorldTransform.ts#TownWorldTransform web/src/world/town/townPlaceUsage.ts#TownUsageStore web/src/world/town/townPlaces.ts#TownPlaces web/src/world/town/townScaleRuntime.ts#TownScaleRuntime web/src/world/town/townStepStore.ts#TownStepStore web/src/world/town/useTownStepReads.ts#TownStepReads web/src/world/townMasterGreeting.ts#TownMasterGreeting web/src/world/town/TownToasts.tsx#TownToastNotes|Page-only scene, camera, animation, placement and renderer state|presentation|page + view + native render key|derived|presentation bounds; page lifetime|web/src/world/board/boardPlacement.ts web/src/world/town/TownEdgeLayer.tsx web/src/world/town/TownInPlaceLayer.tsx web/src/world/town/townInPlace.ts web/src/world/town/scene/townHud.ts web/src/world/town/scene/townInteraction.ts web/src/world/town/scene/townScene.ts web/src/world/town/scene/townSceneCamera.ts web/src/world/town/scene/townSceneDiff.ts web/src/world/town/townActors.ts web/src/world/town/townAmbient.ts web/src/world/town/townArrivals.ts web/src/world/town/townBoardPlacement.ts web/src/world/town/townBuildingLayers.ts web/src/world/town/townBuildingSigns.ts web/src/world/town/townCamera.ts web/src/world/town/townHostRect.ts web/src/world/town/townPlaceUsage.ts web/src/world/town/townWorldTransform.ts web/src/world/town/townPlaces.ts web/src/world/town/townScaleRuntime.ts web/src/world/town/townStepStore.ts web/src/world/town/useTownStepReads.ts web/src/world/townMasterGreeting.ts web/src/world/town/TownToasts.tsx
memory|server/src/world/runtime-registry.ts#worldRuntimeRegistry|Current runtime leases and generation ownership|connections|immutable connection id + generation|source|configured connections|server/src/world/runtime-registry.ts
memory|server/src/storage/world-storage.ts#openWorldLedger|Committed worker read caches: ledger, Board, profiles, apartments and core|storage|instance + family revision|cache|durable family limits|server/src/storage/world-storage.ts
memory|server/src/agent/profile-store.ts#ProfileStore|Acknowledged profile/chime reads and legacy standalone JSON port|profiles|profile id / revision|cache|64 profiles|server/src/agent/profile-store.ts
memory|server/src/service/world-service.ts#createWorldService|Composition-owned runtime handles, move queues and readiness generations|connections|connection id + generation|derived|configured connections|server/src/service/world-service.ts
memory|web/src/store.ts#store|Active-connection Spaces topology and transient shell state|spaces|connection id + generation + native id|cache|live runtime topology|web/src/store.ts
memory|web/src/world/town/useTownOffice.ts#useTownOffice|Page-only expanded rooms and desk reveal limits|town|room key|source|24 initial desks; 20 more per expansion|web/src/world/town/useTownOffice.ts
memory|server/src/world/relations.ts#relationObservations|Runtime spawn claims before retained Board projection|groups|connection + terminal + parent claim|derived|RELATION_LIMITS|server/src/world/relations.ts
memory|web/src/world/apartments/useApartments.ts#worldApartmentsStore web/src/world/bin/useWorldBin.ts#worldBinStore web/src/world/town/townPlaceUsage.ts#townUsageStore web/src/world/usage/usageStore.ts#usageAnalyticsStore web/src/world/shipyard/shipyardStore.ts#ShipyardStore web/src/world/worldSources.ts#WorldSourcesStore|Shared browser apartment, Bin, usage, release and source projections|world-model|page + server revision + record/repository id|cache|upstream family limits|web/src/world/apartments/useApartments.ts web/src/world/bin/useWorldBin.ts web/src/world/town/townPlaceUsage.ts web/src/world/usage/usageStore.ts web/src/world/shipyard/shipyardStore.ts web/src/world/worldSources.ts
memory|web/src/world/worldRoomCache.ts#roomInputCache|Immutable room-input projection variants|world-model|workspace object + input fingerprint|cache|2 variants per weakly held workspace|web/src/world/worldRoomCache.ts
memory|web/src/world/worldFrameScheduler.ts#WorldFrameScheduler|Page animation frame scheduling|presentation|page + frame callback|derived|active callbacks; page lifetime|web/src/world/worldFrameScheduler.ts
memory|web/src/world/board/boardDrafts.ts#createDraftStore|Unsent Board drafts and in-flight saves across remounts|drafts|note key|source|none — user decides|web/src/world/board/boardDrafts.ts
file|assistant/.invalid-state-*.json|Quarantined malformed Ranger state preserved on load|ranger|quarantine UUID|source|none — user decides|server/src/assistant/service.ts
file|~/.cache/herdr-world/launch/*.json *.terminal|Private per-launch Claude MCP files on the agent's host (the named servers only; 0600 in a 0700 folder) and the terminal each belongs to|profiles|random launch id|derived|deleted with its terminal: swept at each harness read and on service start; unclaimed after 10 minutes|server/src/agent/harness-host.ts
file|profiles/*|Opt-in service CPU profiles|diagnostics|capture id|derived|1–300 second capture; no automatic retention|server/src/config/server-config.ts
file|.*.tmp .world-snapshot-*/snapshot.sqlite|Private atomic-write and snapshot staging files|storage|target + attempt id|derived|operation lifetime|server/src/config/data-paths.ts server/src/storage/world-schema.ts
`;

export const storageCatalog: readonly CatalogEntry[] = rows
  .trim()
  .split("\n")
  .map((row) => {
    const [store, locations, meaning, feature, identity, role, limit, code] =
      row.split("|") as [
        CatalogEntry["store"],
        string,
        string,
        string,
        string,
        CatalogEntry["role"],
        string,
        string,
      ];
    return {
      store,
      locations: locations.split(" "),
      meaning,
      feature,
      identity,
      role,
      limit,
      code,
    };
  });

const sessionSecretFileName = "session-secret.json";

/** Every DataPaths property must resolve to a cataloged location. */
export const dataPathCatalog = {
  root: "<data>/",
  settings: "settings.json",
  connections: "connections.json",
  board: "boards/board.json",
  ledger: "boards/world-ledger.json",
  agentProfiles: "agent-profiles.json",
  webPush: "web-push.json",
  sourceSecrets: "source-secrets*.json",
  instanceRegistry: "instances/*.json",
  sessionSecret: sessionSecretFileName,
  assistant: "assistant/",
} satisfies Record<keyof DataPaths, string>;
