# Inspector notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Inspector reads: its title `shared/worldNames.ts`; status `shared/agentStatus.ts`; colour and look `shared/worldAppearance.ts` (`WorkspaceInspectorAgentIdentity.tsx`); task summary, kind and allowed actions `shared/worldFacts.ts`.

**Surfaces:**
- Town/Board/Desk selection, common navigator/tab strip and Actions open the shared Inspector.
- Headers offer dock/undock, resource tabs, worktree chooser and pane selection; Settings controls opening mode.
- Phones use the same resources through a compact full-screen window and Back.
- Back to chat: an agent window on Terminal, Changes, Files or Commits shows **‹ Back to chat** (icon only; name and tooltip "Back to chat") at the start of its bar (the window keeps Close). A bar too narrow for its labelled tabs beside ‹ shows them as icons first (`data-tab-icons`), then moves the views into the view menu; Close, minimize, maximize and ⋯ stay put. Only when even that leaves no room (the narrowest Columns) is **Back to chat** the first ⋯ item (`web/src/components/useInspectorBarFit.ts` measures the room). The agent's name comes first at every width: the tab labels, then the tabs, Back to chat and Maximize give way before it shows less than its first ten characters and an ellipsis (or all of it), counting the icon, the pane switcher glyph (#1846) and the Town skin's wider letters (`readableIdentity`); only the narrowest windows, with nothing left to fold, show less. Back to chat keeps its place before the views do: its room counts the views as the view menu they fold into, so the two never take turns. On a phone's Terminal the pane switcher glyph gives way to Back to chat first (the pane strip below still switches panes; `data-pane-map-hidden`, `InspectorPaneMap.css`). `web/src/components/InspectorBarFit.browser.tsx` sweeps window widths, skins, views and names. The browser's Back on a desktop and the phone's Back return it to Chat first; the next Back closes the window (desktop: the newest shown window; phone: its windows as one screen) and the view stays. Both are layers of the shared system Back stack (`web/src/systemBack.ts`, `desktop` option); while an agent window holds the desktop's Back, menus, pickers and Composer opened above it (`desktop: "stacked"`, the popup default) close first. Chat's own Timeline and Session panels belong to Chat.
- TUI/core reuse the resource surface; core applicability follows coreInspector and its runtime adapter.

Windows paint from the published observation before the existing qualified runtime focus chain. Errors appear inside the originating window; a closed window or superseded selection cannot receive a delayed result. For testing only, open `?inspectorFocusFailure=1` and then an agent: the parameter is removed immediately and that activation shows a synthetic focus failure. Reopening retries normally.

Superseded or aborted focus clears its own window's pending state even when another window is now selected. Only a focused-list observation started after that activation settles can prove the tab closed. A newer activation of the same window retains its own pending state; sibling switches show any focus failure on the newly selected pane. Repeated activations before the browser commits a frame reuse the admitted tab window. Unchanged observations preserve both pending and settled focus state, so reconciliation converges without reopening or duplicating a window. Automatically showing the requested Chat once it becomes readable preserves that activation's pending native focus. Pending and background windows cannot reclaim keyboard focus through delayed terminal callbacks.

A multi-pane tab always offers **Switch pane** in its title (tooltip), for TUI panes and core terminals placed in the same tab. Missing TUI layout keeps a list of the published members available; admitted layout draws the actual split, including vertical splits. Core uses the member list. This is presentation of World's tab membership, never a second topology store. The glyph's title columns must outrank the title's own column rules, because the built app can load `WorkspaceInspectorHost.css` after `InspectorPaneMap.css`; an equal rule once put the glyph under the avatar on every path (#1845).

**Code:**
- `server/src/workspace/git-snapshot.ts` and `server/src/utils/process-utils.ts` release a timed-out local Unix Last Step lock after the writer exits. Retry after it finishes. SSH termination remains separate.
- `web/src/components/WorktreeLifecycleDialog.tsx`, `web/src/components/WorktreeLifecycleDialog.test.ts`
- `server/src/workspace/files.ts`, `server/src/workspace/files.test.ts`; `server/src/workspace/local-files.ts` and `server/src/workspace/host-file-read.ts` (with their tests) read an absolute path without the room's current folder (#1988)
- `web/src/world/inspectorOpening.ts` — admits native focus only after paint and keeps delayed failures with the presentation intent.
- `web/src/world/InspectorPaneSelector.tsx` — qualified membership shared by both runtime projections.
- `web/src/components/InspectorPaneMap.tsx`, `web/src/components/InspectorPaneMap.css`; `web/src/components/InspectorPaneMap.browser.tsx` (run by `VisualPreview.browser.test.ts`) loads the window's sheets after the map's, as the built app does, and checks the glyph is first and uncovered in plain and Town titles at phone and desktop widths.
- `web/src/components/InspectorLoadingShell.tsx`, `web/src/world/inspectorFocusTrial.ts`, `web/src/world/inspectorPreload.ts`
- `web/src/world/useWorldInspectorWindows.ts`, `web/src/world/WorldTerminalPortalList.tsx`, `web/src/TabTerminalPaneLayout.tsx`, `web/src/components/useTerminalAutoFocus.ts`
- `web/src/world/WorldInspectorConversation.tsx`, `web/src/components/WorkspaceInspectorHost.tsx`
- Back to chat: `web/src/components/InspectorWindowBack.tsx` (control, inner-view and desktop window layers); `web/src/systemBack.ts` with `web/src/systemBack.test.ts` (`desktop`; stacked popups and Composer join it above an agent window); `web/src/world/SharedViewCreation.browser.tsx` (Files → Chat → closed, desktop and phone); `web/src/world/WorldTerminalHandoff.browser.tsx` (‹ beside maximize at 548px, ⋯ fallback in narrow Columns); `web/src/world/windows/WindowControls.test.ts` (`backItem`).
- Names: `web/src/world/worldInspectorSelection.ts` (World leaves) and `web/src/components/agentDisplayName.ts` with `web/src/components/InspectorPaneMap.tsx` (Spaces panes, through `useWorldPanes` in `web/src/world/runtimeStore.ts`) show World's published `name`; no `name · harness` title
- `web/src/world/fileViewer/` — file viewer (#1988): `fileViewerState.ts` (per-pane tabs, scroll, tree folders and picked checkout in page memory, pruning, `spacesFileViewerPane`; `useViewerTreeFolders` feeds `FileExplorerPanel`'s `folders`), `fileViewerRead.ts` (read space, refresh, deleted), `FileViewerWindows.tsx` (a `WorldPanel` per room, opened from `web/src/world/WorldControlPlane.tsx`), `besideWindowRect` in `web/src/world/windows/windowManager.ts` with `web/src/world/useWorldInspectorWindows.ts`; `SpacesFileViewer.tsx` (Spaces' docked viewer: the open Inspector's room's, else the focused room's, mounted by `SpacesFileViewerSlot` in `web/src/appShellLayout.tsx`); opens come from `openInViewer` in `web/src/world/WorldInspectorConversation.tsx`, `handleTerminalWorkspaceFile` in `web/src/appPanelActions.ts` `openInFileViewer` (quick open, Changes, App commands) in `web/src/appPanelActions.ts`, and `openInViewer` in `web/src/appShellChrome.tsx` (Spaces, the active pane via `spacesViewerPaneId`); pruning by `useFileViewerPruning` in `FileViewerWindows.tsx` (called from `WorldControlPlane.tsx` and `SpacesFileViewer.tsx`); the checkout picked on this page through `pageChoice`/`onSelect` in `web/src/useAgentWorktree.ts`; and the tree-only Files in `web/src/components/WorkspaceInspectorHost.tsx` / `web/src/components/FileExplorerDialog.tsx` (`onOpenFile`); navigator, editor and window place (#2035): `FileViewerBody.tsx` (tabs, reads, edit bar, `useFileViewerEdit`), `FileViewerNavigator.tsx` (lazy; Files | Library switch, rooms with `FileExplorerPanel`), `FileViewerLibrary.tsx` with `fileViewerLibrary.css` (lazy; Library side, rules page, "Read by", readers from the Library hall's `hallReaders`/`bookReaders` via `fileViewerLibraryModel.ts`; tabs keyed by `memoryEntryPath` in `shared/memory.ts`), `AgentLibraryButton.tsx` (agent window header, `agentLibrary` in `WorkspaceInspectorHost.tsx`), `FileViewerEditor.tsx` (lazy CodeMirror 6; `fileViewerEditorDoc.ts` keeps the line separator), `fileViewerSave.ts` (`world.act` `file.write`, Library `update`), the server `file.write` in `server/src/workspace/file-write.ts` with `shared/textFingerprint.ts`, and `savedFloatingTerminalGeometry` in `web/src/world/floatingTerminalPreferences.ts` (window place keyed by `fileViewerPlaceKey`, written by `WorldPanel`'s `placeKey` in `WorldControlPlane.tsx`)
- `web/src/sourceFileLinks.ts`, `web/src/components/InspectorSourceFiles.tsx`, `web/src/components/RangerSourceFiles.tsx`; no worktree (#1790): `agentHasNoWorktree` in `web/src/useAgentWorktree.ts`, host reads and the **No worktree** note (`AgentWorktreeResource` `hostClient`, `AgentWorktreeHostNote`) in `web/src/components/AgentWorktreePicker.tsx`
- `web/src/rangerSourceNavigation.ts`
- `web/src/world/useInspectorFileIntent.ts`
- `web/src/components/inspectorCheckout.ts`, `web/src/components/AssistantPanel.tsx`, `web/src/components/FilePreviewContent.tsx`, `web/src/components/filePreviewDetails.tsx`, `web/src/components/FileMediaPreview.tsx` (video, unpreviewable file with Download; video MIME types in `shared/filePreview.ts`, `server/src/workspace/preview.ts`)
- `web/src/terminalFileLinks.ts` (`resolveTerminalFileCandidates`: relative paths through the shared `resolveSourceFileLink` bases from the pane's `foreground_cwd`/`cwd`, workspace root last; candidates inside the workspace checkout stay checkout-relative so `file.resolve` confines them like the read, #1875), `web/src/terminalLinkProvider.ts`
- `web/src/components/TerminalView.tsx` (file links in `bindTerminalOutput.ts`, `openPathInInspector` in `useTerminalViewSession.ts`, the menu in `TerminalViewLayout.tsx`), `web/src/components/TerminalFileLinkMenu.tsx`
- `web/src/world/useWorldInspectorController.ts`
- `web/src/testing/SourceLinksFixture.tsx`
- `server/src/agent/worktree.ts`
- `web/src/world/coreInspector.ts`

**Tests:**
- `web/src/world/InspectorInstantOpen.quick.browser.test.ts`, `web/src/world/InspectorInstantOpen.browser.tsx` — synthetic click-to-paint breakdown and desktop/phone ordering/failure acceptance.
- `web/src/world/coreInspector.test.ts` — native-focus admission fences bounded-list absence, while retired generations still remove windows.
- `web/src/world/inspectorOpening.test.ts` — deterministic supersession/abort before paint and during native focus, same-window retry ownership and post-settlement retirement.
- `web/src/world/WorldFoundationApp.test.ts`, `web/src/world/WorldTerminalHandoff.*.test.ts`, `web/src/world/WorldTerminalHandoff.browser.tsx` — stable focus reconciliation, created-window presentation before focus, and lifecycle checks after native focus completes.
- `web/src/world/testing/inspectorChatAcceptance.tsx` — Chat controls and core/TUI selectors, including missing layout and vertical splits.
- `web/src/world/WorldInspectorWorktree.test.ts`, `web/src/world/WorldInspectorChatWorktree.test.ts`
- `web/src/chatFocus.test.ts`, `web/src/sourceFileNavigation.test.ts`
- `server/src/herdr-core/source-links.test.ts`, `server/src/herdr-core/source-links.quick.browser.test.ts`, `server/src/agent/worktree.test.ts`; `server/src/herdr-core/source-links-host.quick.browser.test.ts` with `web/src/sourceFileHostLinks.browser.tsx` and `server/src/herdr-core/testing/host-source-links.fixture.ts` — an agent without a worktree in Town's agent window at 1280px and 390px: the file viewer opens with Chat shown, media, failures in the viewer, Chat width and scroll place, a stale host keeping the last text
- `web/src/filePreviewNavigation.browser.test.ts` with `web/src/filePreviewNavigation.browser.tsx` — Spaces: the file viewer docks beside the stage while the Inspector keeps Files (`checkSpacesFileViewer`); Files tree, quick open and preview links open the viewer, with link/tree/refresh ordering, alias fragments, refresh and its failure, and the Inspector's Changes at two widths

**Pitfalls:**

- An Inspector represents one qualified tab, with selected pane-specific agent resources.
- Files and Changes share the admitted agent worktree; workspace defaults cannot substitute.
- Navigator selection replaces the docked conversation; explicit docking swaps presentations.
- Delayed focus/resources must not put one identity over another agent's content.
- No Inspector CLI exists; native operations remain owned by their captured runtime.

## Usage reference

### Admission boundaries

Immediate presentation applies to agent and terminal windows. Workspace resource
opens keep their existing qualified focus-before-read admission: a rejected or
timed-out Inspector admission cannot start Files, and retry opens only its Inspector.
Created terminals use the published World observation that admitted their exact
identity, including a workspace that the current rendered view has not seen yet.

`web/src/world/HostsFilter.browser.tsx` covers workspace rejection/timeout and
qualified navigation. `web/src/world/SharedViewCreation.quick.browser.test.ts` covers new
workspaces through every view on desktop and phone. The Desk cancellation case
in `web/src/world/testing/deskRevealCancellationAcceptance.ts` drives the fixture
clock to the held read: cancellation before admission leaves no window; after
paint it retains the admitted window without dispatching late native focus or
recording a successful recent open.

### Handoff browser evidence

The seven `WorldTerminalHandoff.*.test.ts` files each register one independent
scenario (shell, windows, admission, resources, resume, authority and shared-inspector).
`web/src/world/testing/terminalHandoff.fixture.ts` shares only runner/build support;
each scenario retains its fresh server, profile, result and original assertions.
The 60-second browser file budget remains unchanged; PR CI supplies current timings.

### Agent worktree in Files and Changes

An agent's **Files** and **Changes** share one worktree, independently of its
launch directory. The service considers the live Herdr pane `foreground_cwd`,
then the same agent session's native transcript/Codex rollout cwd or explicit
checkout report, then its branch matched in a scoped `git worktree list`.
The location line names the selected tree and branch; its source mark explains
**Live pane**, **Session cwd**, **Agent report** or **Branch match**.

Open that location popover for **Worktree** candidates and **Refresh**; phones
use the same choices in a bottom sheet. Pick a
radio choice to apply it to Files and Changes together. Repository-listed
alternatives are viewing choices, never branch ownership claims. Equal-rank
matches need a choice; stale or replaced-session evidence stops resource access
until refreshed. When the agent's binding changes while it works, Files, Changes
and Commits keep their last view, marked **Worktree changed · Showing last
observation**, and stay non-actionable until the worktree is read again
(opening one of them reads it). Chat and Terminal are never held by the
worktree: Chat's message box and controls keep working. For testing only,
`?worktreeChanged` makes the first agent window opened see its worktree
evidence as stale; opening Files reads it again. Files never silently
falls back to the workspace checkout. Only an agent whose worktree evidence has
been read and has none selected opens Chat links on the host (see Agent file
references).
Detached HEAD is supported. An outside-Git or inaccessible cwd is shown as
unconfirmed evidence, without scanning neighboring repositories.

An agent may still report its checkout with `herdr-world agent-checkout
/absolute/checkout --pane w1:p1`, optionally `--pr HTTPS_URL`. The report belongs
to that exact session, expires with replacement/restart, and its link is labelled
**Reported PR**. It is evidence rather than a claim of ownership; viewing another
candidate does not rewrite it. Existing file and Git actions use the selected
root and revalidate its qualified binding before acting.

If a previewed file becomes unavailable, its preview shows a notice instead of
closing the window: choose a current worktree or another file, then **Retry
preview**. Chat and its draft stay open.

## Workspace Inspector

Open Files, Changes, or Chat with the TabBar Inspector button,
`Cmd+Shift+B` on macOS, or workspace/agent context menus. The header identifies repository,
branch/worktree, and checkout path. Inspector and Annotations leave the primary
sidebar's visibility unchanged. Workspace rows show the latest PR/MR status while
keeping workspace names visible; Inspector commit navigation preserves focus and
refreshes Files after changes. PR/MR refreshes keep the current badge visible.
Badges also survive reloads and reconnects: the last known status stays visible
as stale, and not actionable, until a fresh lookup on a ready connection
replaces it. The browser keeps that cache per connection and destination, with
only what badges and links show. Badge lookups wait behind interactive
requests, and identical lookups share one answer.
A failed refresh leaves the last known result dimmed with its successful check
time; the status card marks it **Last known**. This fallback belongs to the same
host, runtime, workspace, checkout and branch; changing targets clears it. A paused branch rebase can retain
its request on detached HEAD; unrelated detached checkouts stay unresolved.

- Activating a desktop terminal preserves a docked Inspector. After prefilling
  review feedback, **Go to agent** closes it and reveals the destination terminal;
  mobile or expanded Inspectors also close on terminal activation.
- Dock right/bottom, resize, or expand without unmounting the terminal. Header
  controls restore/close; Esc dismisses transient UI, not the Inspector.
- Tab switches keep it open. Workspace switches restore the target checkout's
  view, selection, and layout. Closing returns to the originating tab if it
  exists, otherwise the active tab.
- Wide layouts show navigation beside content; narrow layouts drill into files
  with overlay/full-screen views. Resize the separator by dragging or
  Left/Right/Home/End; double-click resets it. Files and Changes save separate
  checkout-scoped widths.
- Agent browsing starts at its cwd only inside the checkout. Terminal links use
  their pane's workspace, not later focus. Changes cover the checkout, not
  proven agent ownership.
- Open closed worktrees before browsing. Missing/prunable worktrees offer cleanup,
  never sibling files. Removal clears only that checkout's resource state.
- Directory targets opened from terminal links offer a New workspace action that
  prefills the name (last directory component) and CWD, unless the directory
  already backs an open workspace.

Preview is read-only: no synthetic terminal tabs or cross-worktree merged changes.
See [resource ownership](../../../../docs/ARCHITECTURE.md#workspace-resource-ownership).

## File viewer

Any file opened in Town, Board or Desk (a Files tree click, quick open, a
Chat, Ranger or terminal link, Changes, a document link) opens in the pane's
**Files · room** viewer. On desktop it opens beside the agent window; on a
phone it is a screen over the agent with Back. In Spaces every file the room
opens (the Inspector's Files tree, quick open, Changes, links in a preview,
Chat and terminal links) opens the viewer of the room's active pane (the
room's own viewer when the Inspector shows another room), docked to the right
of the terminal and Inspector (close it with ×; Back on a phone). Spaces docks
whichever open viewer a file last opened in, of the room the Inspector shows
and the focused room's active pane: a file from an Inspector showing another
room appears beside it, and a later terminal, Chat or Inspector open in the
focused room shows that room's file again. The Inspector
keeps its Files tree, as in Town, so reading never requires leaving Chat. The agent window keeps
Chat or Terminal. The viewer has its own tabs (close one with ×; closing the
last closes the window). Closing the window keeps the tabs for the next open.

The navigator and viewer belong to the pane: each pane keeps its open files,
shown file, scroll position per file, the Files tree's open folders and a
checkout picked instead of its own working folder, keyed by connection and
pane id, never by the agent's current folder. The state stays while the pane lives (its agent finishing or
waiting in the bin keeps it) and is forgotten once a fully observed host no
longer has the pane; an offline or stale host forgets nothing. Nothing is
stored for now: the state lives in page memory only (24 panes × 12 files, 64
folders and one checkout each), every view of the page shows the same state
for a pane, and a reload or another device starts fresh, each pane showing its
own working folder. A picked checkout lasts until reload.

Each tab holds the file's absolute path on the room's connection and reads it
without the agent's worktree binding (on the host's Files rules, through the
room or another live room on the same connection), so a moved working folder
never closes or blanks it. The host reads an absolute path without the room's
current folder, so a room whose folder was moved or removed still reads its
open files; a relative path still needs that folder. The shown file is read
again every 4 s while the viewer is visible, and a cached text shows at once
while a newly shown file is read again. **Refresh preview** is busy until its
read returns. A deleted file shows **Deleted · showing the last text**; an
offline or stale host keeps the last text and shows **Host offline or stale ·
showing the last text** until the host is current again. The Files tree stays in
the agent window (tree-only); review annotations on a file are not offered in
the viewer yet.

The viewer's side panel is a navigator (#2035): **Project** picks a top folder,
one of the host's rooms or **Library**. A room shows the same Files tree; the
Library lists its notes by source. Opening one opens it as a viewer tab. Below
560px wide the navigator hides; the panel button beside the tabs shows it over
the file. **Edit** turns a text file into an editor (CodeMirror 6, loaded the
first time): Ctrl+D adds the next match, Ctrl+Alt+↑/↓ add cursors, Ctrl+F finds,
Ctrl+H or Ctrl+Alt+F replaces, Ctrl+G goes to a line, Ctrl+Z / Ctrl+Shift+Z or
Ctrl+Y undo and redo, Ctrl+S saves. Markdown has a **View / Edit** switch; View
renders the draft. A tab with unsaved changes shows ●, and so does the window
title. **Save** writes through World (`file.write` on the room's own connection
and generation, a Library note by its revision) and is refused when the file
changed since the draft started: the viewer then offers **Reload (drop mine)**
or **Keep mine** (the next save overwrites). A draft with nothing unsaved
follows the file on disk. Folders, binary and images, files over 512 KiB and
Library entries that are not Markdown notes stay read-only with the reason
shown. Closing a dirty tab or the page asks first; drafts are never stored.
On desktop the window moves by its title bar and resizes, and its place and
size per pane are kept with the floating windows' places (the catalogued
`worldFloatingTerminalGeometry:v1`); on a phone it stays a screen with Back.

## Agent file references

Click a file reference in Chat or a Ranger answer to open it in the room's
**file viewer** at its line. Terminal references retain `:line[:column]` through **Preview file**
on desktop and phone. A linked worktree, ignored folder (including `.agents/`)
or sibling repo opens without changing spaces. The preview labels the actual
repo/worktree and branch observed on the file's host; non-Git files show their
directory. **File not found** includes the full path and **Copy**.

In every view a Chat link opens in the **file viewer**, and Chat stays shown;
a link that cannot open says why there, in one line. An agent with no worktree (a coordinator in a repository root, a plain
folder) still opens its links: absolute and recorded-folder paths read on its
own connection under the host's Files rules below, without a worktree binding,
and Files shows **No worktree · The file opened from Chat is read on this
host.** with **Choose a worktree**. A selection being read again does not read
on the host.

Relative references stay inside the admitted checkout after canonicalization;
`..` traversal and symlinks out of it are refused. Explicit absolute references
use the host's existing Files filesystem-read policy (POSIX `/`, limited by the
World process owner's OS permissions). Gitignore does not grant or deny reads.
There is no new root grant. Reads keep the originating immutable connection,
runtime generation and selected agent binding; stale bindings cannot fall back
to another host. Ranger uses the answer's observed sources; multiple sources
show a labelled source choice, and no source shows an unavailable notice.

For preview acceptance, open `?sourceLinksFixture` on the preview. The parameter
is removed immediately. The synthetic Chat, Ranger answer and **Terminal links**
exercise worktree, ignored, sibling and missing targets without reading real
files or contacting runtimes. Browser acceptance uses that same UI with real
temporary Git repositories and an isolated in-process core host.

## Git Worktree Lifecycle

- Create a linked worktree from freshly fetched `origin/main` without changing
  the source branch or dirty files; a repository without an `origin` branches
  from its checked-out commit. Discover/open existing worktrees.
- See checkout paths, open/closed state, branch status, and uncommitted counts.
- Focus open worktrees, run `git pull`, or enable per-checkout branch updates.
- Remove linked worktrees with confirmation, hooks, process cleanup, and recovery
  that preserves residual files when safe removal fails.

Open **Worktree Lifecycle** from a workspace context menu or search
`worktree lifecycle` in the command menu. In World's navigator, repository
workspaces offer the same button and create/remove menu entries on desktop and
phone; a stale or failed host shows them but leaves them inert. The workspace
list clips long worktree and branch names at the start, so their distinctive
end stays visible.

Each repository can choose where its new worktrees go with **Worktree
location** (workspace context menu, command menu or Worktree Lifecycle); empty
keeps Herdr's default. **Settings → Worktree command** sets a **New
worktree command** and a **Remove worktree command** that run from the source
repository on the workspace's host instead of Herdr's own creation and
removal; after a removal command, Herdr closes the workspace. `{path}`,
`{branch}`, `{base}` and `{repo}` are replaced shell-quoted, and `{force}`
becomes `--force` for a forced removal. A repository's own **Worktree
command** and **Remove command**, set in Worktree Lifecycle, win; leave them
empty to let Herdr do it. These settings belong to the workspace's connection.
Ranger can run a configured command but never set one.

### Paseo Worktree Hooks

Define [Paseo hooks](https://paseo.sh/docs/worktrees) under `worktree` in the
repository's `paseo.json`:

```json
{
  "worktree": {
    "setup": "bun install",
    "opened": "./scripts/worktree-opened.sh",
    "teardown": "./scripts/worktree-teardown.sh",
    "removed": "./scripts/worktree-removed.sh"
  }
}
```

| Paseo hook | When Herdr World runs it | Working directory |
| --- | --- | --- |
| `setup` | After a new linked worktree has been created and opened | New worktree |
| `opened` | After an existing linked worktree has been opened | Opened worktree |
| `teardown` | Before a linked worktree is removed | Worktree being removed |
| `removed` | After removal finishes | Source checkout |

For `setup`, `opened`, and `teardown`, the target checkout's `paseo.json` wins;
only an absent file falls back to the source checkout. After removal, `removed`
normally uses the source configuration because the target no longer exists.

Commands run through `sh -c`. The following variables are available:

| Variable | Value |
| --- | --- |
| `PASEO_HOOK` | `setup`, `opened`, `teardown`, or `removed` |
| `PASEO_CHECKOUT_PATH` | Target worktree path, including the former path for `removed` |
| `PASEO_SOURCE_CHECKOUT_PATH` | Parent/source checkout path when known |
| `HERDR_WORLD_HOOK_EVENT` | `worktree.created`, `worktree.opened`, `worktree.before_remove`, or `worktree.removed` |
| `HERDR_WORLD_HOOK_CHECKOUT_PATH` | Same target path exposed under a `HERDR_WORLD_`-prefixed alias |
| `HERDR_WORLD_HOOK_SOURCE_CHECKOUT_PATH` | Same source path exposed under a `HERDR_WORLD_`-prefixed alias |

Notices show hook outcomes and bounded diagnostics (exit code, stderr, or error).
Failed `teardown` stops removal: fix/disable the hook before retrying. Other hooks
are not transactional: failed `setup`/`opened` does not undo creation/opening;
failed `removed` cannot restore a worktree.

Hooks default to enabled. Disable them per repository in **Worktree hooks** or
**Worktree Lifecycle**, which also show detected configuration and commands.
With `--ssh-host`, configuration and execution are remote. **Hooks are trusted,
unsandboxed code:** review `paseo.json` before creating, opening, or removing.

### Automatic Branch Updates

Fetch `origin/main` and merge into enabled checkouts' current branches every
10 minutes by default. The UI shows interval and last result. Manage saved
per-checkout settings in **Settings → Automatic branch updates**, workspace context
menus, or Worktree Lifecycle.

Runs skip dirty or detached checkouts, verify branch/HEAD/worktree stayed unchanged
during fetch, and abort conflicting merges. Updates run only while the workspace
is open in the current connection.

## File Explorer and Preview

- Browse a cached, expandable tree, optionally including hidden files. Search
  loaded names/paths by substring or glob: `r*md`, `?.txt`, `[abc]*`, `{md,mmd}`,
  and `**` are supported. Patterns with `/` match loaded paths; matching is
  case-insensitive. Git badges mark changed files/directories; ignored files
  are dimmed.
- Choose **Browse filesystem** in the toolbar to opt into read-only browsing
  outside the workspace on the connected host. Use **Parent directory** or enter
  an absolute directory to preview references, copy paths, or download files.
  **Workspace only** restores the tree. This mode is off by default and resets
  on browser refresh or checkout/connection changes.
- Preview text with line numbers, syntax highlighting, and `Cmd/Ctrl+F` search.
  Use **Refresh preview** beside Copy to reload the current file from disk
  without reopening it; the selected Raw/Rendered mode is preserved.
  Markdown offers Raw/Rendered views with Mermaid diagrams in code fences.
  `.mmd`/`.mermaid` files offer Diagram/Source views and accept leading comments,
  document headers, and Mermaid fences. Diagrams have independent zoom, Fit, and
  100% controls; scroll to pan or use Ctrl/Cmd + wheel to zoom.
- Follow Markdown file links within the Inspector: relative to the document,
  leading `/` from workspace root, and heading fragments within the destination.
  For absolute reference files, links resolve from the file directory and
  leading `/` resolves from the filesystem root.
  External links open a new browser tab.
- Preview SVG, PNG/APNG, JPEG, GIF, WebP, BMP, ICO, and AVIF images with zoom and
  Fit controls, plus PDFs and workspace-local Markdown images. Phones and other
  browsers without a PDF viewer draw a PDF three pages at a time, with Previous
  pages and Next pages. Videos (mp4, m4v, webm, ogv, mov) stream inline; one
  the browser cannot play says so and offers **Download**. Other binaries say
  **This file type can't be previewed.** with **Download**; image and video
  decoding depend on the browser.
- Drag uploads onto the root/directory. Download files or workspace-scoped
  `.tar.gz` directories; copy absolute paths; delete with confirmation.
  Open actions by right-click or touch long-press.

File operations and previews work locally and over SSH.

## Review Annotations

- Open **Annotations** independently next to **Inspector** in the workspace bar (or
  the narrow-screen view switcher). The panel stays available when Inspector is
  closed and opening it does not change Inspector's view. The tab shows the
  current checkout's comment count, including saved drafts. Use the tab or
  Annotations shortcut to toggle the panel, or its close button to dismiss it.
- Desktop annotations float over the workspace by default.
  **Pin annotations** switches to a fixed layout beside or below the workspace;
  **Float annotations** restores the overlay. The choice stays in this browser.
  Mobile uses an explicit Annotations surface with touch controls.
- Click/drag diff line numbers or source annotation gutters to comment on lines;
  release opens the editor with file, range, and content snapshot.
- Select rendered Markdown passages to capture their text and nearest heading.
- Select terminal text with the mouse, then choose **Add comment** to capture
  the passage and pane label, even with the Inspector closed. Terminal quotes
  have no buffer coordinates and are not re-anchored; missing panes are marked
  unavailable.
- Edit, delete, or reorder mixed checkout-scoped comments. Copy compiled feedback or
  pre-fill a selected Agent pane; **delivery never submits**. Review and press
  Enter manually. After pre-fill, **Go to agent** opens the destination pane/tab.
- Copy retains the browser-local draft. Successful pre-fill removes only unchanged,
  delivered comments; edits made during delivery and failed deliveries retain work.
  Leaving the draft's workspace or connection during pre-fill retains the original draft,
  even after returning. Closing Inspector or Annotations does not discard drafts.
  Blank comments cannot be delivered.
- Refresh re-anchors matching file/diff content and marks unresolved anchors stale
  without losing captured quotes.

## Diff Viewer

- Browse a directory tree with staged, unstaged, untracked, conflicted, and
  branch-diff badges plus added/deleted counts.
- Choose **Working tree**, **Against branch**, or **Last step** (latest completed
  agent-activity snapshot, including commits/untracked files; not proof of ownership).
  Branch mode uses the repository's recorded default, then its configured default,
  main or master. Select a local or remote-tracking branch already present on the
  host; inspection never fetches. The choice is saved per repository and host.
- Read files in repository order. Large, truncated, and `linguist-generated=true`
  diffs start collapsed and render on expansion.
- Choose desktop side-by-side/unified views; mobile is unified. Wrapping saves
  independently for desktop/mobile. Search with `Cmd/Ctrl+F`, Enter/Shift+Enter,
  or previous/next controls. Text is syntax-highlighted with Shiki in a background
  worker using the same supported languages as Files Preview (plus richer Shiki
  variants); unknown languages stay plain text. Images have previews.
- Jump to File Explorer from a diff. Working-tree context menus (right-click,
  long-press, or keyboard menu key) offer open, copy relative/absolute path, and
  status-matched stage, unstage, mark resolved, discard unstaged, or delete
  untracked actions, with destructive-action confirmation.
- The same context menu's **Repository** group offers **Stage All Changes**,
  **Unstage All Changes**, **Discard All Unstaged Changes…** and **Delete All
  Untracked Files…**, each with its affected-file count.

Scope, view mode, wrapping, and recent selection persist per checkout/browser.
Git actions recheck status/content and reject stale menus instead of destroying
newer work.
