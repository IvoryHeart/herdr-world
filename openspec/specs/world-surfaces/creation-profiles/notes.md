# Creation Profiles notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Actions New workspace/tab/agent, Town room +, Board New tab/note launcher and Spaces reach creation.
- Shared tab-strip, mobile creation and Inspector shortcuts use the same preparation/completion path.
- Settings, Actions, launcher, Board and Town's University reach profile editing and harness readiness/login guidance; the University's hall and colleges hire saved agents (see the [Town notes](../town/notes.md)).
- Every view starts an agent with `world.launch`; TUI uses bounded native starts and first-prompt delivery, core its own launch admission.

The factory Codex Reviewer includes review instructions and requires no skills. Skills added in the profile editor still need to be available on the destination harness.

**Code:**

- `shared/agentProfile.ts`
- `server/src/storage/reviewer-profile-upgrade.ts`, `server/src/storage/world-schema.ts`, `server/src/storage/profile-import.ts` (one-time refresh of the former factory Reviewer in SQLite and legacy imports)
- `server/src/usage/claude-launch-settings.ts`
- `server/src/usage/claude-launch-settings.test.ts`
- `web/src/creationRequests.ts`
- `web/src/world/useWorldCreatedTerminal.ts`, `web/src/world/createdTerminalAdmission.ts` (bounded qualified completion, publication/navigation versions, cancellation)
- `web/src/world/runtimeStore.ts`, `web/src/store/sessions.ts` (World publication and per-connection navigation sources)
- `web/src/world/agentProfiles.ts` (`openProfileEditor`; `takeProfileEditorInTown` while Town's University shows; `launchAgent` shows a start's note, such as skills skipped on a host whose harness files World could not read)
- `web/src/world/AgentLauncherDialog.tsx`, `web/src/world/agentStarts.ts` (closes on a created outcome; Town arrival on a confirmed one)
- `web/src/world/ProfileEditor.tsx` (a window, or `inPlace` as the University's diploma card; skills, servers and each harness's note from `worldCollegeHost` in `web/src/world/colleges.ts`: `profileHarnessNote` in `agentProfiles.ts` shows a college's published `state`, the same the University's floors show; `launcher.catalog` gives only kinds and readiness)
- `web/src/features/appearance/AppearanceHost.tsx` (profile editor events and launcher handoff)
- `server/src/rpc/world-launch.ts` (`world.launch`: the one agent launch route; runs the core launch or the Herdr launcher on the room's own connection and records history)
- `server/src/rpc/launcher.ts` (a TUI start opens its tab in the room's project folder: `workspace.get`'s checkout, else the focused pane's folder; core rooms use `folderOf` in `server/src/herdr-core/operations.ts`)
- `server/src/agent/profile-launch.ts`
- `server/src/rpc/launcher-probe.ts` (`publishedCatalog`: both runtimes' New agent catalogs from World's published host rows)
- `web/src/world/HarnessReadinessSummary.tsx` (New agent's readiness rows; missing harnesses fold into Not installed (n))
- `server/src/agent/profile-attach.ts` (skills and servers as launch options; refusals; `launchedProfile` starts without them, with a note, when the host's harness files cannot be read), `server/src/agent/harness-host.ts` (per-launch files on a Herdr TUI host, written through `dd`'s standard input; for a herdr-core host only built in memory, `claude-config`), `server/src/herdr-core/launch-file.ts` (a herdr-core launch waits, without echo, for its file's path), `server/src/herdr-core/runtime.ts` `launchFile` (core keeps the file beside the terminal with `terminal.put`, then World types its path; on failure the terminal is ended), `server/src/herdr-core/operations.ts` (`launchCore`), `server/src/rpc/core.ts` (offers `terminal.put` or starts without the servers, "update hc there")
- `web/src/world/colleges.ts` (each host's harnesses: World's published `harnesses`, the one harness list, in the replica; `copySkillThroughWorld`, Copy to… as a `world.command`), `web/src/world/town/TownUniversityCards.tsx` (the University's hire card (**Hire and start**, **Edit agent**), + New agent's harness choice, and one panel per harness: its status, Skills with where each comes from and who uses it and one **Copy to…** menu from `skillCopyTargets` (installed harnesses, disabled with a reason where World would not copy, the rest behind Not installed), MCP servers with **Add server…** (the harness's own command from the registry), Saved agents with Edit and Hire); a saved agent's skills and servers are ticked in `web/src/world/ProfileEditor.tsx`'s checklists and saved through `saveProfile`
- `web/src/world/AgentProfileLink.tsx`, `web/src/world/profileLink.ts` (the profile and its "may have changed" note)
- `server/src/{rpc,share}/**/{core,runs,launch,shared-run-program,run-env}{,.test}.ts` (share-world: a `world.core.launch` naming `share_task` on a shared container is claimed on that connection and generation (`claimShareTaskRun`), started in the task's worktree with its model relay and placeholder (`openSharedRun`), then settled (`settleShareTaskRun`); the tests cover a claim, a refusal without a token, and a lost prompt and cleanup keeping its claim)

**Tests:**

- `web/src/world/SharedViewCreation.quick.browser.test.ts`
- `web/src/world/useWorldCreatedTerminal.test.ts`, `web/src/world/createdTerminalAdmission.test.ts`
- `web/src/worldCreation.test.ts`
- `web/src/world/agentStarts.test.ts`, `web/src/components/AgentLaunch.browser.tsx` (launcher outcomes: created closes, failure stays)
- `shared/agentProfile.test.ts`
- `server/src/rpc/world-launch.test.ts`
- `server/src/rpc/launcher-tap.test.ts`
- `server/src/rpc/launcher-probe.test.ts`
- `server/src/world/harness-list.test.ts` (one harness list across the published snapshot, the CLI and both runtimes' New agent catalogs)
- `server/src/agent/profile-attach.test.ts`, `server/src/agent/harness-host.test.ts`, `server/src/rpc/launcher-attach.test.ts` (also: a hired agent starts in its room's folder, local and remote), `server/src/rpc/core.test.ts` (a herdr-core Claude launch: `terminal.put` then its path typed, a refused file ends the terminal, a core without `terminal.put` starts without the servers)
- `web/src/world/town/TownUniversityCards.dom.test.tsx` (hire through `world.launch` with Hire and start, Can't hire, signed out, repository-only note, refusal actions, a hire waiting on a question linking to the agent, the harness panel's sources and used-by, Add server… commands, the Copy to… menu with five installed harnesses (one made up), a shared-folder harness disabled with its reason, its toast and refusal, + New agent's chooser, the diploma's checklists and in-place Remove, the diploma's Town routing), `web/src/world/town/TownUniversityOldProfiles.dom.test.tsx` (profiles saved before `mcp_servers`)

**Pitfalls:**

- A method advertisement is not this browser's prepared source attachment.
- Global creation confirms one host; All hosts never means broadcast.
- A lost reply may mean creation happened; do not automatically relaunch.
- Admission observes publication and browser navigation revisions; equal wall timestamps never merge distinct observations.
- Readiness/login commands are host-specific; World shows login text rather than typing it.
- Profile definitions are World-owned, but current assignments are Herdr-owned; see appearance.
- No profile-management CLI is specified here; CLI integration commands manage skills.

## Usage reference

- **New agent and agent profiles.** **New agent** starts an agent in a new
  tab of a room you choose, from a profile (one tap) or from any agent kind the
  host's Herdr supports. It is in the Actions menu of Town and Board, on Board's hub (**+**
  beside the bin), on each
  Town room's dashed **+** seat (zoom into the room first), beside **+** in
  Spaces' tab bar,
  and in Board's New tab dialog. The room seat preselects its room; the
  launcher's first choice, **Terminal**, creates a plain shell tab. World
  creates an agent's tab, starts the harness
  through Herdr, waits until it is ready, then sends the first prompt; if the
  harness stops on a question (such as Claude's folder trust) or exits at
  once, it says so and offers to open the tab. While a start is in flight, the
  pressed choice stays marked busy and a **Starting …** line says what World is
  doing; after 10 seconds of real waiting it reads **Taking longer than
  usual** (there is no progress bar or countdown, and the icon stays still
  with reduced motion). Progress and outcomes stay in view above the choices.
  When World confirms the start, Town plays the new agent's **arrival**: it
  steps out at the town center (when started from the town center's **New
  agent**) or at the bus stop nearest its room (started anywhere else), walks
  the streets to its building's front door, goes in to its desk and sits
  down, and a sparkle and its name fade over it. The walk outdoors takes at
  most 3 seconds and the walk in at most 2.5; several starts at once arrive
  0.7 seconds apart. Agents already in Town, a reload, a failed or uncertain
  start and returning to Town never play it. With reduced motion the agent is
  at its desk at once with a still highlight that fades. Once World created the agent (a confirmed
  start, or an uncertain one that names its terminal, such as an agent
  stopped on a trust, update or first-run question) the launcher closes and opens
  the new agent's or terminal's window once World shows it, on Herdr TUI and herdr-core hosts alike, even when Hosts hides that host;
  the outcome's reason stays as a notice and the desk shows the agent waiting
  for you. An uncertain attempt with no terminal keeps its explanation and
  disables start choices. Open its existing tab or close the launcher before
  another attempt. A definite failure lets
  you retry, log in or edit profiles.
  - The launcher shows whether each harness is installed and logged in on the
    host, asked with the harness's own status command (`claude auth status`,
    `codex login status`; Pi reports only whether it is installed). **Log in**
    opens a small tab and shows the harness's own login command to copy and
    run there. World never types into it, and never sees or stores
    credentials. Failed or unreadable probes remain unknown, with the safe
    check source/time, **Check again** and existing **Edit profiles** controls;
    only confirmed absence blocks a supported harness. Windows probes remain
    unsupported. See [readiness evidence](../../../../docs/harness-readiness.md).
  - **Agent profiles** (Settings → Agent profiles, Actions → Agent profiles,
    Edit profiles in the launcher and Board, or a diploma in Town's
    University; the town center ring no longer has Profiles) set a name, home room, role,
    colour, brain (harness, model, Codex reasoning effort, permission mode),
    skills (the `SKILL.md` folders that harness reads on the host and in the
    room's repository), MCP servers (the ones that harness already has on the
    host; World never adds or edits one; both pickers list World's
    published colleges for the host chosen on the Skills tab), tools, a
    starting brief
    with `{{name}}`, `{{task}}`, `{{room}}` and `{{spawned_by}}`, and a Town
    look: skin, hair, outfit (including a dress or a captain's jacket),
    colours and an accessory, with a live preview. Reviewer, Builder,
    Designer and FirstMate are starters you can edit or delete.
  - At launch a profile becomes the harness's own configuration: Claude Code
    gets an inline subagent definition (`--agents` and `--agent`, the fields of
    `.claude/agents/*.md`) and `--permission-mode`; Codex gets `-m`, `-a`,
    `-s` and `-c` options with the role as developer instructions, and only
    the named skills and servers turned on; Pi gets `--no-skills --skill` for
    each named skill; other kinds start plainly and get the role in their
    first prompt. Claude's servers come from a per-launch file on the host:
    on herdr-core, kept by core beside the terminal (`terminal.put`) and
    removed with it, the one thing World leaves on another host; on Herdr
    TUI, readable only by the user and deleted with its terminal. A core
    without `terminal.put` starts the agent without its servers and says to
    update hc there. A profile that
    names a skill or server found neither on the host nor in the room's
    repository, one that needs sign-in or
    approval, or one its harness cannot attach (planned, with the reason) is
    refused before start, with the names, the host and the next step. The
    editor shows the exact command. The agent's window and the Inspector show
    the profile as it is now, with "This profile may have changed since this
    agent started": World keeps no launch receipt yet. The new tab takes the profile's colour and its agent wears
    the profile's look in Town.
  - Profile assignments and the Town master travel with their terminal in Herdr
    and are shared by Worlds connected to that Herdr. Profiles and chimes stay
    per World; an unknown profile shows its recorded name with the default look.
    Closing the terminal or restarting Herdr ends its assignment and role.
    The newest Town master assignment wins; moving the role still asks first.
  See the [New agent exercise](../../../../docs/TUTORIAL.md#new-agent).
New workspace and worktree dialogs suggest readable two-word names. Suggestions
load asynchronously; editing the name takes precedence over a late suggestion.

New room (New workspace) picks its **Folder** on the chosen host, Herdr TUI
and herdr-core alike:

- **Recent folders** are up to six buttons, by name with the full path as a
  tooltip: the folders that host's panes and rooms work in, the focused pane's
  first, then the most recently active. The folder defaults to the most recent
  one, else `~` (home); one tap on another recent folder, then **Create**,
  makes the room there.
- The folder is checked on the host as you type: it shows the resolved path,
  **Up to <parent>** and its subfolders to browse, or the error. **Tab**
  completes a typed path to the shared start of the matching folders. Create
  waits for the check of a typed folder; the default folder does not.
- A herdr-core room keeps its folder: core checks it on its host, refuses a
  missing one, and starts the room's shells and agents there. App spaces and
  worktree rooms keep their own folders.
