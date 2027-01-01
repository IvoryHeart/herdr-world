# Shell Navigation notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Spaces and the shared shell read: names `shared/worldNames.ts`; status `shared/agentStatus.ts`; tab colours `shared/worldAppearance.ts`; hosts, the Hosts filter and host order `shared/hostGrouping.ts`; manual agent order `shared/worldAgentOrder.ts`; pins `shared/worldPins.ts`; allowed actions `shared/worldFacts.ts`.

**Surfaces:**

- View picker and canonical /town, /board, /desk, /spaces routes reach the four views.
- The shared navigator, tab strip, Hosts filter, Actions and Find or act work across views.
- Phone navigation, Zen, Back, transient menus and mobile shell commands share that frame.
- TUI/core use the same shell; unsupported target actions explain their runtime capability.

**Code:**

- `web/src/shortcutCheatSheet.ts`
- `web/src/shortcutCheatSheet.test.ts`
- `web/src/shortcutPreferences.ts`
- `server/src/config/ui-settings.test.ts`
- `web/src/useAllServerAgentSessions.ts`
- `web/src/useAllServerAgentSessions.test.ts`
- `web/src/layerStack.quick.browser.test.ts`
- `web/src/components/MobileControls.tsx`
- `web/src/appShellTopology.ts` selects exact-generation World navigation for App and annotations; status/activity updates leave the shell idle and status-bearing children subscribe independently. The shared `withAgentActivity`/`publishedPanes` projection preserves agent-list names in annotation and browser-local window labels, plus stale-host statuses. The open pane switcher reads current rows; browser-local selection stays presentation state. `web/src/components/useMobileControlsDrag.ts` measures on placement/geometry/viewport changes and drag start, never unrelated commits; it skips controls without a box (the stack hidden beside a terminal), whose stale WebKit `bottom` would move the offset on every pass (#1858). `web/src/App.tsx` (hooks in `web/src/app*.ts`; layout in `web/src/appShellLayout.tsx`, top-bar actions in `web/src/appShellChrome.tsx`), `web/src/appAppearance.ts` (existing appearance keys, pre-paint application): the hidden navigator mounts on first reveal (then keeps its state), terminal owners only when present; default-scale startup avoids a zoom probe and Town leaves file/diff prefetch to the shown surface. `web/src/settings/useSettingsHome.ts` defers its initial sign-in read until Town paint and refreshes when Menu or Settings opens.
- `web/src/world/WorldTerminalHandoff.*.test.ts`
- `web/src/world/WorldFoundationApp.tsx`, `web/src/world/WorldControlPlane.tsx`: navigator and Inspector code load on demand; closed workspace/confirmation dialogs stay unmounted. Cold Town admission: `web/src/world/townStartup.ts`; native production regression and reveal checks: `web/src/world/TownStartup.browser.test.ts`.
- `web/src/world/visualRouteActions.ts`
- `web/src/world/worldSearch.ts`
- One search: `web/src/world/worldFinder.ts`, `web/src/world/WorldViewToolbar.tsx`, `web/src/world/viewSearchShortcut.ts`, `web/src/commandBoxKey.ts`, `web/src/world/town/useTownSearch.ts`, `web/src/world/board/useBoardSearch.ts`
- Find any agent: `web/src/world/worldCommandBox.tsx`, `web/src/components/CommandCombobox.tsx`, `web/src/components/CommandActionItem.tsx`, `web/src/components/commandNumberShortcuts.ts`, `shared/harnessLabels.ts`; Files and In files (#1943): `web/src/components/commandCodeSearch.tsx` (the box's rows, typing pause on `web/src/clock.ts`, stale answers dropped, **No matches**), `web/src/world/worldCodeSearch.ts` (which projects, the service's `file.search` on each project's connection and generation, limits and notes; loaded as the box opens by `web/src/world/lazyCodeSearch.ts`), `server/src/workspace/search.ts` (`file.search`; a folder outside git is searched plainly), `codeSearch` in `web/src/world/WorldFoundationApp.tsx` and `web/src/App.tsx`, `readCodeProjectKey` in `web/src/world/code/codeProjects.ts`, `web/src/world/code/codeFront.ts` (the project Code displays, told by `web/src/world/code/CodeView.tsx`; a result opened in its workbench as Open in Code does, through `web/src/world/code/codeOpenRequest.ts`); "run test": `worldTaskActions` in `web/src/world/worldCommandBox.tsx` opens `web/src/world/ProjectTasks.tsx`
- herdr-core terminal in Spaces and its strip (#1390): `web/src/world/SpacesCoreTerminal.tsx`, `web/src/world/SpacesCoreStrip.tsx`, `web/src/world/spacesCore.ts`, `web/src/world/useSpacesCore.ts`, `web/src/world/spacesCoreTerminal.css`, `spacesSurface.tabs` in `web/src/appShellLayout.tsx`, `selectTab` in `web/src/appShellState.ts` (prop type in `web/src/appProps.ts`), `selectOnly` in `web/src/components/WorkspaceTree.tsx`
- `web/src/world/document/`: the document window of `herdr-world open doc` (#1975), with `shared/worldDocument.ts` (which folders a document may come from, checked on the service and in the page), `doc` in `server/src/features/open/resolve.ts` and `placeWorldDocument` in `web/src/world/worldOpen.ts`; the window `DocumentWindow.tsx` (mounted in `WorldControlPlane.tsx`; opened by `documentEvents.ts`), `DocumentBody.tsx` (`WorldPanel` and the Files preview), `documentFolderClient.ts` (every Files read and file address names the document's folder; checked by `documentWorkspace` in `server/src/workspace/files.ts`), `documentFollow.ts` (re-reads through the connection's `file.read`), `documentWindow.css`; the service remembering admitted folders (`keepFolder` in `server/src/workspace/files.ts`). The rest of `herdr-world open` (#1383): `shared/worldOpen.ts` (kinds, link), `shared/placeSettings.ts` (the Settings page of each place), `server/src/features/open/` (resolve, CLI, delivery), last sighting in `server/src/features/presence/register.ts`, `web/src/world/worldOpen.ts` through `openFound` in `WorldFoundationApp.tsx`, links via `listenForTaskNotificationActivation` in `web/src/taskNotifications.ts`, `entryId` in `web/src/world/town/TownLibraryHall.tsx`
- `web/src/layerStack.ts`
- Runtime groups and the navigator: `web/src/world/runtimeGrouping.ts`, `web/src/world/runtimeGrouping.settings.tsx`, `web/src/world/useHostGroups.ts`, `web/src/world/navigatorGroups.ts`, `web/src/world/WorldNavigator.tsx`
- Spaces rows read World's published names (#1525): `usePublishedPaneName` and `AgentRow` in `web/src/components/WorkspaceAgentRows.tsx` (agent and terminal titles, context-menu header), `nestedAgentPaneIds` in `web/src/components/WorkspaceRows.tsx`, the tab chips' desk name in `web/src/workspaceTabChips.ts` and server-session tab labels in `web/src/useAllServerAgentSessions.ts`
- `web/src/worldHosts.ts`
- `web/src/store/uiSettings.ts`
- `server/src/terminal/settings-rpc.ts`

**Tests:**

- `web/src/world/testing/shellWorldFixture.ts` publishes explicit fake-runtime edits, including split geometry, for `web/src/paneJump.browser.tsx`, `web/src/filePreviewNavigation.browser.tsx` and `web/src/annotations.browser.tsx`; `web/src/appShellState.dom.test.ts` (finish render isolation, live switcher, agent-list label/rename preservation, published focus/name and browser-local selection, wrong-generation refusal, unselected browser navigation never creates a parked terminal); `web/src/components/useMobileControlsDrag.keyboard.test.ts` (zero layout reads on unrelated commits, drag/keyboard/Composer geometry, a hidden stack's stale position); `web/src/world/WorldFoundationApp.test.ts`
- Spaces names: `web/src/components/WorkspaceAgentRows.test.ts`, `web/src/components/WorkspaceTree.servers.test.ts`; fixtures stand in for World's publication through `web/src/world/testing/publishedNames.ts` and `web/src/world/testing/fakeWorldAggregate.ts`
- `web/src/world/visualRouteActions.test.ts`
- `web/src/world/worldSearch.test.ts`
- One search: `web/src/world/worldFinder.test.ts`, `web/src/world/viewSearchShortcut.dom.test.ts`, `web/src/world/worldSearchMatches.test.ts`, `web/src/world/HostsFilter.browser.tsx` (delayed workspace arrivals publish through World for pending/timeout Inspector admission), `web/src/world/WorldTerminalHandoff.browser.tsx`
- Find: `web/src/world/spacesCore.test.ts`, `web/src/world/useSpacesCore.dom.test.ts`, `web/src/world/WorldNavigatorWorktree.browser.tsx` (core host rows), `web/src/world/worldCommandBox.test.tsx`, `web/src/commandBoxKey.dom.test.ts` (also Files and In files: after the agents, selection kept, opened at the line, a stale search dropped, **No matches**), `web/src/world/worldCodeSearch.test.ts` (no matches, offline host, host not answering, cut list, too many projects, an agent's own worktree, Code's project), `web/src/world/code/codeFront.dom.test.ts` (opened at the line in Code, in place), `web/src/components/CommandCombobox.test.ts`, `web/src/foundTerminalReveal.dom.test.ts`; open: `server/src/features/open/open.test.ts`, `web/src/world/worldOpen.test.ts`, `shared/worldDocument.test.ts`, `server/src/workspace/document-files.test.ts`, `web/src/world/document/documentFolderClient.test.ts`, `web/src/world/document/documentFollow.test.ts`, `web/src/world/WorldInspectorKeptFile.test.ts`
- `web/src/systemBack.browser.tsx`
- `web/src/world/SharedViewCreation.browser.tsx` waits for the selected view's rendered effects, canonical URL and owned Back traversal before starting creation; creation must then preserve that route.
- `web/src/world/runtimeGrouping.test.ts`
- `web/src/world/navigatorGroups.test.ts`
- `web/src/worldHosts.test.ts`
- `server/src/terminal/runtime-grouping-*.test.ts`, `server/src/terminal/runtime-grouping-schedules.fixture.ts`
- `server/src/terminal/settings-rpc.test.ts`

**Pitfalls:**

- The Hosts filter is not the operational connection selector.
- Actions capture the explicit entity; hidden Spaces focus must never supply a target.
- Retired Office/Graph/Tree routes redirect without creating a Back loop.
- `herdr-world open` is shell navigation's only CLI and opens only through `openFound`, search's path, except a document, which search does not list and which opens in its own window; connection CLI ownership is in runtime-federation.

## Usage reference

- **Spaces** is the focused operational workspace: terminals, files, changes,
  annotations, worktrees, and Agent History for one selected connection.
- **Town**, **Board** and **Desk** show the aggregate of local and SSH hosts.
  **Hosts** (in the top bar; on a phone in Zen, in the corner view menu too)
  defaults to All hosts and persists an explicit host set independently
  of **Manage connections**; both places show and change one filter per
  browser. It lists one row per machine (this computer or one SSH
  destination, as Town's buildings), Herdr TUI and herdr-core together, named
  by its first runtime: `<name> · ready`, or `<name> · 1 of 2 reconnecting`
  when its runtimes differ. Checking or unchecking a machine covers all its
  runtimes; the count and "N hosts" count machines. Unchecking the last
  checked machine leaves **No hosts** (an empty selection, kept on reload);
  **All hosts** brings everything back. The selection is saved
  as connection IDs (`web/src/world/hostsFilter.ts`), so one saved before
  #1227 shows its whole machine (`hostsFilterByMachine` in
  `web/src/worldHosts.ts`). Each runtime's own state stays in **Manage
  connections**. Filtering preserves open resources and terminals;
  removed saved identities are pruned, with an explained return to All hosts
  when none remain. Offline hosts keep labelled roots; an empty catalogue offers onboarding.
- **Point the owner at something** (`herdr-world open <kind> <id>`, #1383):
  - **Kinds:** an agent (`--chat`, `--terminal` or `--files`; plain opens
    Chat, or the terminal when its harness has no Chat), a room
    (`workspace:<ID>` or its name), a question (its ask ID), a Library entry
    (a memory entry ID or path, or an artefact ID), a view, and the Settings
    page of a place of the town (`settings observatory`; `shared/placeSettings.ts`),
    and a document (`doc <path>`, below).
  - **Where it opens:** the World page that saw the owner last; with `--all`,
    every open page. It lands where choosing the element in search lands.
    Any target other than a Settings page first closes an open Settings
    (`closeSettings` in `web/src/settings/host.ts`), so it shows in front.
  - **The link:** printed every time, in the notification link format, with
    no token; `--print` prints only the link. An unverified caller opens
    nothing: it gets the link and, with `--json`, the facts below. There, `network_links` has the same link at each address
    World listens on for other computers; none when it is loopback only.
  - **Outside the browser:** for an agent on the Herdr TUI, `--json` also has
    `attach`: the program that shows its terminal in another terminal, and
    whether it runs on World's computer (`server/src/features/open/attach.ts`).
    The Herdr app view opens its desks with it, after comparing the answer's
    terminal and generation with what it showed. World never runs it.
  - **Refusals:** an unknown id exits 4; an ambiguous one exits 3 and lists
    its matches with `pane:`/`workspace:` IDs and `--connection`; an offline
    host exits 3.
  - **Spaces:** a question can't open there (no Needs you); an agent's Chat
    or Files opens its terminal, with a notice.
  - **Waiting:** a link opened as World starts waits for its host's first
    snapshot; a Library entry also waits for that host's first shelf read
    (`libraryDecided` in `web/src/world/memory/memoryTargets.ts`).
  - **A document** (`open doc <path>`, #1975): a relative path is taken from
    the caller's folder. World shows it only from inside a room's folder or
    an agent's working folder on that host, never from a disk's root or a
    home folder; anything else exits 3, and a page refuses a hand-made link
    to it. The page then reads it relative to the folder that allows it
    (`document_folder` on `file.read` and the file download); the host checks
    that folder is still the room's or one of its agents', and refuses a file
    whose real path, symbolic links followed, leaves it, and any write. The
    caller's own host is searched first
    (`--connection` names another). The page opens it in a window beside
    Town, Board or Desk (over Town from Spaces; full screen on a phone, Back
    closes it), one document at a time. The Files preview renders it:
    Markdown with its pictures, HTML with its resources from the same folder
    (an agent's working folder as well as a room's), images, PDF, other text
    as it is. The window reads it through the host's
    connection, again every 3 seconds while the page is shown, and shows a new
    version when the file changes; a missing file shows its error until it
    returns. World never writes it. An open document keeps reading by its
    own path when the agent's working folder changes: the service remembers
    each folder it admitted for a document or an agent's worktree (in memory,
    64 per connection, real-path check unchanged). A file opened from an
    agent window's Files is held by its own path in the file viewer beside it
    (`web/src/world/fileViewer/`), so it stays open the same way.

## Workspace, Tab, and Pane Navigation

- Browse workspaces and recognized agents; create, rename, focus, pin, or close
  workspaces and create, rename, colour, switch, or close tabs.
- Group linked Git worktrees under their repository. Pin workspaces/worktrees
  to the top and collapse groups; preferences stay in this browser.
- With more than one server connected, the Spaces workspace list's heading
  switches between **Current** and **All servers**. All servers lists every
  ready connection's workspaces and agents from World's shared observation,
  labels each with its server and keeps worktrees nested. Selecting a row opens
  its server; another server's menu only navigates. Stale hosts stay out, and a
  failed observation shows its error.
- A host is a machine, always. World's navigator puts this computer's Herdr
  TUI and herdr-core under one heading with a **Herdr TUI** row and a
  **herdr-core** row (each with its own tree, colour and actions); Desk's
  other-host summaries, the Hosts control (each machine's
  runtimes named inside its row) and its filter count and name machines the
  same way. A machine on its own runtime keeps a plain host row.
- **Settings → This World → Group runtimes** decides only how Town's buildings
  and Board's zones draw a machine's runtimes, for every browser: **One per machine** (the default),
  one building; **One per runtime**, one building per runtime (two
  connections to one socket are one runtime). It never changes how many
  hosts there are.
  The value lives in the service's settings (`ui.runtimeGrouping`); the
  browser keeps no copy. One browser's earlier Town buildings choice moves
  there once, as an `only_if_absent` update the service applies inside its
  settings writer. Changing it is a World command (`world.command`, entity
  `setting`) that leaves one history entry; a plain settings write of it is
  refused. The service works out both levels, hosts (machines) and Town's
  buildings, with members, order and labels (`shared/hostGrouping.ts`), and
  publishes them with the setting in one World revision; host lists read
  `hosts` through `hostGroupOf` / `groupByRuntime` in `web/src/worldHosts.ts`,
  and only Town and Board read the buildings (`groups`, Board through
  `buildingGroupOf`).
- Workspace rows show numbered tab chips with each tab's agent status, folding
  extra tabs into **+N**, and keep the server badge in the right column. In
  Spaces a chip focuses its tab; in World's navigator it selects the workspace
  without moving Herdr's focus.
- Split panes right/down, resize boundaries, focus neighbors, zoom, or close.
  Drag a pane handle onto another tab in the same workspace, onto a pane edge
  in that tab, or onto **+** to break it into a new tab. Hover a tab to open its
  panes before dropping. Overflowing desktop tab strips offer scroll controls.
- Search workspace, worktree, file, tab and pane actions in the command
  menu (`Cmd+K` on macOS, `Ctrl+K` elsewhere, or `Cmd+Option+K`/`Ctrl+Alt+K`
  from a terminal or text field). It is World's one search: `/` and
  `Cmd+F`/`Ctrl+F` open the same box, and so do a view's search button and the
  phone's **Find or act**. A workspace-relative or
  absolute path opens the file. Two characters or more, after typing
  pauses, also search files: **Files** (names) and **In files** (lines) come
  after every other group, so agents and rooms stay first and the selected
  row stays. The project in front is searched alone (the project Code
  displays, the open window's agent worktree or room, the selected agent or
  room; in Spaces the focused room); with none, up to 5 shown projects are,
  each row labelled with project and host. An agent working in a worktree
  outside its room's folder is its own project, searched in that worktree
  (`agent_worktree`, as its Files does) and opened beside its window; when its
  worktree can't be read the box says so, and its room's checkout stands in
  only when the agent reports working inside that checkout (never another
  room's folder, never an unreported one). Spaces searches its host's rooms
  only. At most 6 files and 10 lines show; a cut list, a skipped project, an
  offline host or one that didn't answer in 4 s is said below the rows.
  Choosing a row opens the file at that line in the file viewer
  (`web/src/world/fileViewer/`), by its absolute path; with Code in front,
  Code shows that project (starting its IDE as **Open** would) and opens the
  file in its loaded workbench in place, as **Open in Code** does
  (`openFoundInCode`). Nothing found
  says **No matches**; a phrase
  must contain every word of a command to list it. Agents are found in its **In World** group,
  in every view (see Find or act in terminal-windows notes); Spaces has no
  separate list of its own connection's agents. The group shows 12 finds at a
  time; its **Next** and **Previous** rows page through the rest without closing
  the box, so agents that read alike stay reachable. Enter or a click goes to a
  found agent in the current view (in Town the box stays open, and choosing the
  same row again opens its Inspector: `go.stays` in `worldCommandBox.tsx`). Shift+Enter or the row's **Open
  terminal** opens its terminal window in the view you are in and never changes the view
  (`openWorldFindHere`); in Spaces, a herdr-core agent shows its terminal in Spaces' terminal area in place of the Herdr tab
  (`web/src/world/SpacesCoreTerminal.tsx`); **Close** returns to the tab.
  Clicking an agent or terminal of a live herdr-core host in Spaces' navigator
  opens it the same way; those rows only choose (no menus, dragging or **New
  workspace**, which are Herdr TUI operations), and a stale host's rows stay
  inert. While a core terminal shows, the tab strip lists that host's live core
  terminals in World's room order, room names between them when there are
  several rooms, the open one marked (`SpacesCoreStrip`). An agent's tab shows
  its name; a plain terminal's shows its own herdr-core name (the pane row's
  `label` from `coreTopology` in `server/src/herdr-core/topology.ts`, which
  World's leaf label uses in every view). A click, the
  previous/next tab shortcuts (`Alt+Shift+←`/`→` by default) or the numbered
  tab shortcuts switch terminals; nothing is sent to herdr-core, and new/close tab keys do
  nothing. Like a find, choosing a tab shows its terminal over an expanded
  Inspector. A terminal that stops leaves the strip; the open one stays, struck
  through as gone. On a phone the strip scrolls and hides with one tab.
  Every terminal a find opens closes an expanded Inspector (or any Inspector
  on a phone) first, through App's `revealTerminal` request.
- Toggle **Zen mode** (`Cmd+Shift+Z` on macOS, `Ctrl+Alt+Z` elsewhere) to hide
  the topbar, tab strip, and sidebar and run the terminal flush to the window.
  Hovering the Exit Zen tab slides the topbar back, and it stays while one of its
  menus is open. The sidebar still toggles inside Zen and returns to its prior
  state on exit; split layouts keep pane borders. Every World view opens in
  Zen by default, with one choice shared by Town, Board, Desk and Spaces; the
  settings menu's **Zen mode** switch turns it off or back on. While Zen is on,
  a view picker beside Exit Zen switches between the views. On a phone, Zen
  hides the top bar and bottom navigation on every root screen, Spaces' list
  included; a corner button opens the views, **Hosts**, **Find or act** and
  **Show the bars**. **Hosts** there opens the top bar's Hosts filter in the
  menu's place, with **Manage connections**, and changes the same selection;
  Tab moves between its controls, and Tab out of it closes it, as Tab closes
  the views menu. On a short screen the menu scrolls, so every choice stays reachable.
  A terminal is a detail screen and keeps its own bar, with Back. Stored in
  this browser.

Herdr 0.9.0 uses **Local navigation** per browser/connection; legacy connections
use **Shared navigation**. Reconnect preserves live selections; reload starts
from Herdr's selection. Closing/moving a selected pane selects a remaining pane
in its tab, then a remaining tab/workspace. Topology changes, terminal sizes,
and same-tab pane focus (including `follow` cwd) remain shared.

Creation preserves Herdr's cwd policy and needs an open, connected source
terminal tab; unavailable sources show an error. An empty session can create its
first workspace directly. See [compatibility](../../../../docs/DEPLOYMENT.md#herdr-compatibility).

### Recent Pane Switcher

The switcher includes the 12 most recently focused live panes plus the current
layout, across tabs/workspaces. Entries show workspace, tab or cwd, and agent
icon/status. Closed panes leave history automatically. The keys below use the
macOS preset; see [other platform bindings](notes.md#keyboard-shortcuts).

| Key | Action |
| --- | --- |
| `Ctrl+Tab` | Open at the previous pane; hold Ctrl and repeat Tab to advance |
| `Ctrl+Shift+Tab` | Move backward |
| `Up` / `Down` | Move through entries |
| Release `Ctrl` or press `Enter` | Switch |
| `Esc` | Cancel |

### Pane Search

`Alt+K` opens search over every live pane on the selected connection, including
panes absent from the recent switcher, and agents on the other ready servers;
choosing one of those opens its server's pane. Filter by workspace, tab, cwd,
agent name, or status. Search terms can appear in any order and must all match;
results retain their recent-first order. Use Up/Down or Tab/Shift+Tab to choose,
Enter to switch, and `Alt+K` or Esc to close. Releasing the opening modifier
does not commit a search selection. Press K in the recent switcher to convert it
to search.

## Mobile and PWA

- Town Chat controls have 44 × 44 px touch targets on phones, including
  buttons drawn smaller than their tap area.
- In an ordinary mobile shell terminal, **Agent terminals** beside Message
  launches an agent in that pane with Enter. Start with an empty shell prompt
  and draft. The pencil edits each command, including arguments or an executable
  not detected on the host; preferences stay in this browser per connection and
  agent. **Reset** restores the detected default. A failed send keeps the command
  in Message. Existing agent and pad terminals do not offer the launcher.
- List panels use the command picker's borderless rows, compact headings and
  selection highlights. World's shared top app bar and managed-window Tabs
  sheet keep their existing navigation and window-restoration behavior.

The Message editor sits below each terminal in normal layout flow. Tap it to
raise the keyboard and compose; Direct explicitly enables raw terminal input.
Tabs and More stay in World's shared top app bar. If an upload finishes after its
Direct destination retires, World keeps the path in the original Message draft
and reports the failed insertion instead of sending it to another pane.

- Responsive terminals, Inspector, and viewport/keyboard handling. **Settings →
  Appearance → Layout → Display mode** offers Automatic/Mobile/Desktop.
  Automatic uses **Mobile up to (px)**: 768 by default, adjustable 320–2560 CSS
  pixels. Mobile stays mobile at any width, including after reload.
- URL overrides `?layout=mobile`, `?layout=desktop`, or `?layout=auto` beat saved
  mode. Choosing a menu mode clears that override, preserving other parameters.
- Choose **Agents on top** or **Workspaces on top** independently for each layout
  under Layout Preferences. This affects the separate Agents panel; mobile defaults
  to agents first, desktop to workspaces first.
- Touch taps and swipes read terminal output without opening the device keyboard.
  The bottom-right keyboard button (**Open terminal input**) opens the composer;
  its **Type directly into the terminal** mode sends keys straight to the pane. A
  light touch tap on the terminal dismisses the keyboard without sending input. Scrolling keeps
  input active. Mouse selection and physical-keyboard input work in either layout.
- Long-press a word directly in the terminal, drag either selection handle, then
  **Copy** or **Add comment**. Copy keeps the selection; **Done** or Escape returns
  to reading without opening the keyboard. Scroll before selecting older output:
  touch handles cover the displayed viewport. Output stays connected and the
  displayed frame freezes until selection ends, then shows pending output.
  Legacy incremental streams resume automatically at a 1 MiB buffered UTF-16
  payload limit without discarding output or a captured comment.
- Configure the floating terminal panel's `2×8` shortcut grid and up to four
  side buttons. Empty editor slots keep their positions but compact at runtime.
  Actions include Ctrl, arrows, Enter variants, full/half-page scrolling, and
  Paste (text or uploaded clipboard-image paths).
- Switch split panes or use the Tabs sheet to create/switch/close tabs when the
  strip is hidden. The composer supports native IME, dictation, multiline text,
  and images: **Insert** does not execute; **Send** adds exactly one Enter.
  Drafts stay in memory per connection/pane; closing their pane/tab/workspace
  asks before discarding them.
- A bundled glyph-only Nerd Font supplies common terminal icons. Install as a
  PWA in iOS/iPadOS Safari, macOS Safari, Chrome, or Edge to remove browser chrome.
  It still needs a reachable Herdr World process, not offline access. Use **Settings →
  Reload page** in the browser or PWA.

Mobile shortcuts and appearance stay in this browser, not Herdr configuration.

## Keyboard Shortcuts

Open **Settings → Keyboard → Keyboard shortcuts** for the searchable
list and preset editor on desktop/mobile. Lists and hints show active bindings.
See the [desktop](../../../../docs/screenshots/keyboard-shortcuts-desktop.png) and
[mobile](../../../../docs/screenshots/keyboard-shortcuts-mobile.png) editors.

- **Automatic** detects macOS/iOS, Windows, or Linux/Android; explicit presets
  override detection.
- **Edit** records/types up to three alternatives, restores defaults, or unassigns
  an action. Editing built-ins creates a custom copy. Overlapping conflicts are
  rejected while ordinary typing, IME, and dialog dismissal stay available.
- **Save as** creates named presets; **Active preset** switches them. Edits save
  immediately on the World service and follow you to every browser, even
  while the selected Herdr connection is offline. A custom preset applies only
  on the platform it was written for; elsewhere that platform's defaults
  apply. **Export/Import** transfers presets as JSON; deleting a custom preset
  returns to Automatic.
- Letter/number bindings use physical keys, unaffected by modifier-produced
  characters. Recording captures only keys the page receives; choose alternatives
  for browser/OS-reserved shortcuts, including macOS tab shortcuts.

Common defaults (Linux/Android overrides follow the table):

| Action | macOS / iOS | Windows / Linux / Android |
| --- | --- | --- |
| Command menu | `Cmd+K`; `Cmd+Option+K` in a terminal or text field | `Ctrl+K`; `Ctrl+Alt+K` in a terminal or text field |
| Sidebar | `Cmd+B` | `Ctrl+Alt+B` |
| Workspace Inspector | `Cmd+Shift+B` | `Ctrl+Alt+Shift+B` |
| Expand / restore Inspector (desktop) | `Cmd+Option+Enter` | `Ctrl+Alt+Shift+Enter` |
| Annotations | `Cmd+Option+A` | `Ctrl+Alt+A` |
| Zen mode | `Cmd+Shift+Z` | `Ctrl+Alt+Z` |
| Recent pane switcher | `Ctrl+Tab` | `Ctrl+Alt+J` |
| Pane Search | `Alt+K` | `Alt+K` |
| Find or act (World's one search, same box as the command menu) | `/` or `Cmd+F` | `/` or `Ctrl+F` |
| Create / close tab or pane | `Cmd+T` / `Cmd+W` | `Ctrl+Alt+T` / `Ctrl+Alt+W` |
| Previous / next tab | `Cmd+Option+Left/Right` | `Alt+Shift+Left/Right` |
| Focus neighboring pane | `Cmd+Ctrl+Arrow` | `Ctrl+Shift+Arrow` |
| Split right / down | `Cmd+D` / `Cmd+Shift+D` | `Ctrl+Alt+D` / `Ctrl+Alt+Shift+D` |
| Zoom / restore pane | `Cmd+Shift+Enter` | `Ctrl+Alt+Enter` |
| Arrange Single / Cascade / Columns / Rows / Grid / Restore | Unassigned; use Actions or set custom keys | Unassigned; use Actions or set custom keys |
| Numbered tab | `Ctrl+1…9` | `Ctrl+Alt+1…9` |
| Numbered command menu action | `Option+1…9` | `Alt+1…9` |
| Workspaces | `Ctrl+Shift+W` | `Ctrl+Alt+O` |
| File Explorer | `Cmd+Shift+E` | `Ctrl+Alt+E` |
| Diff Viewer | `Ctrl+Shift+G` | `Ctrl+Alt+G` |
| Agent chat | `Cmd+Shift+H` | `Ctrl+Alt+H` |
| Search raw preview / diff | `Cmd+F` | `Ctrl+F` |
| Send composer / add review comment | `Cmd+Enter` | `Ctrl+Enter` |
| Copy terminal selection | `Cmd+C` | `Ctrl+Shift+C` / `Ctrl+Insert` |
| Terminal paste | `Cmd+V` | `Ctrl+V` (also `Ctrl+Shift+V` on Linux) |
| Open terminal links / file paths | `Cmd+Click` | `Ctrl+Click` |

Linux/Android uses `Ctrl+Alt+Shift+T` to create tabs, `Ctrl+Alt+Shift+D` to
split right, and `Ctrl+Alt+Shift+S` to split down, avoiding common Linux desktop
shortcuts for launching a terminal or showing the desktop.

Terminal copy, page/half-page navigation, and modified Enter are configurable
here. Copy needs a selection; plain `Ctrl+C` remains terminal input. Native text
editing, editor search, and shell/agent keys follow those apps. Native clipboard
gestures remain; remapped paste needs the browser Clipboard API. Touch controls
use the separate **Mobile terminal shortcuts** editor.

Esc dismisses dialogs, menus, notifications, and update banners. Tab/arrows
navigate controls. The pane switcher accepts Up/Down, Enter, or release of its
opening modifier. Diff search uses Enter/Shift+Enter for next/previous. Select in
mouse-aware apps with Option-drag (macOS) or Shift-drag (elsewhere).

## Shortcut cheat sheet

On desktop, open the searchable, read-only overview of your active shortcut preset
with Cmd+Shift+K on macOS or Ctrl+Alt+Shift+K on Windows/Linux, the top-bar command
icon, Actions, or Settings → Shortcut cheat sheet. Numbered actions collapse into 1–9
rows. Customize assignments in Settings → Keyboard shortcuts.
