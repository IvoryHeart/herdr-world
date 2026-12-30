<!-- markdownlint-disable MD033 -->
<!-- Explicit anchors keep section links usable in both GitHub and Pages. -->
<!--
  This is a learner's guide: short steps, what to do and what you will see.
  Change it only when a learner's steps change. Edge cases, limits, refusals and
  internals belong in capability notes. `bun run build:site` fails when a step or
  paragraph grows past its limit or the page past its word budget.
-->

# From your first terminal to a workspace that travels

Herdr World puts your coding agents in one place you can open from any
browser: who is working, who needs you, and what they changed.

In this tutorial you give an agent one small task (improving a README),
follow it, check what it changed, and then pick it up from your phone.

> **You need:** a computer with a project you may change, and an agent CLI you
> are signed in to, such as Claude Code or Codex. No Git, SSH or networking
> knowledge is needed to start.
>
> **Time:** about 5 minutes to get started and 30 minutes for chapters 1 to 6.
> Remote access takes another 15 to 25 minutes.

This page is only reading material: World itself runs on your computer.

Looking for one feature? [Help](./HELP.md) shows what each screen can do,
with pictures. In World, press ? beside the views for the same help.

## 1. Get started

<a id="start"></a>

### How the pieces fit

```text
Your browser or phone
      |
Herdr World   (the app you see)
      |
Herdr TUI or herdr-core (runs your terminals)
      |
Your shells and agents
```

- **Herdr TUI or herdr-core** runs the terminals. They keep running when you close
  the browser, but stop if the computer sleeps or shuts down.
- **World** shows them in your browser and lets you act on them. Every view
  shows the same World, and a change made in any view goes to the runtime or
  store that owns it.
- **Agents** stay ordinary command-line tools. World does not provide models
  or sign you in to them.

### Install and open World

1. Install World by following
   [Install a release](./DEPLOYMENT.md#install-a-release). If neither the Herdr TUI
   nor herdr-core is installed, the standalone installer installs herdr-core
   and starts it; otherwise it keeps what you have.
2. Start World and leave it running:

   ```bash
   herdr-world
   ```

   Using the Herdr plugin instead? Start it with its
   [startup action](./DEPLOYMENT.md#herdr-plugin) and take the login URL from
   its log.

3. On the same computer, run `herdr-world open` in another terminal. It opens
   your browser signed in. (Starting with `herdr-world --open` does the same.)
4. World opens on **Town**. If no runtime is running, Town offers **Set up
   herdr-core** (or **Use the Herdr TUI instead**); nothing is installed until
   you confirm.
5. With **herdr-core**, use the connection steps below, then choose **New
   agent → Terminal**. In the shell, change to your project's folder with
   `cd` (`Set-Location` in PowerShell).
6. With the **Herdr TUI**, open **Spaces → +** (New workspace), set
   **Folder** to your project (tap a recent folder or type a path), and choose
   **Create**. Select its shell. Run `pwd` (`Get-Location` in PowerShell) to check your folder.

**You are done when:** the terminal shows your project's folder.

### Use an existing herdr-core

1. Run `hc server start` on its computer. In World, open **Hosts → Manage
   connections → Add herdr-core**, choose **This computer**, **A Unix host over SSH**
   or **A Windows host over SSH**,
   keep session **default** unless you changed it, then connect.
2. Return to Town. **New agent** says **Starts in herdr-core**. You can keep
   a Herdr TUI connection too; choose its room for a TUI launch.

See the [runtime support table](../openspec/specs/herdr-core-runtime/notes.md#runtime-support) for versions
and limits. Continue from your project shell above.

![Spaces showing synthetic workspaces, recognized agent states, and a live terminal](./images/herdr-world-desktop-spaces.png)

### Four views of the same work

| View | Use it to |
| --- | --- |
| Town | See each agent as a character in a small town, and who needs you. World opens here. |
| Board | Lay agents out as cards on a pin board, beside your own notes. |
| Desk | Work through a queue: who needs an answer, what finished, what is running. |
| Spaces | Work in one workspace's terminals, files and changes. |

Switch views with the view picker at the top edge (on a phone, the corner
button). Views open full-screen; choose **Exit Zen** to show the menu bars.

**Hosts** sits in the top bar; on a phone, it is also in the corner button's
menu. It starts at **All hosts**. Choose fewer to narrow what you see; this
never disconnects anything. **Manage connections** adds a computer over SSH or
reconnects one. A disconnected host stays visible, marked
**Disconnected · Reconnect**.

### Keep World up to date

When a new release is out, World tells you once and puts a dot on **Menu**.
Install it when you are ready with **Menu → Upgrade to …**.
After an upgrade, open tabs offer **Reload**; your terminals keep running.

## 2. Find what needs you in Town

<a id="town"></a>

![Town with two host buildings, receptions holding waiting and finished agents, the expenses billboard, the fuel board and the post office](./images/herdr-world-desktop-town.png)

### Look around

Each computer is a **building**, each workspace a **room**, each tab a
**table**, and each agent a **character** at its seat. Plain shells show a
prompt instead of a character.

1. Drag the background to pan. Use **+** and **−** to zoom between town,
   building, room and desk; **ALL** shows the whole town.
2. Tap a room to zoom in. Hover its nameplate for its card: how many agents
   are working, waiting or done, and what the room cost today.
3. For Herdr TUI agents, zoom to a desk to read its current step, such as
   **Run the login tests · tests 3m**. Core agents show their reported status.
4. Press the sky button below **ALL** and pick **Night** under **Time of
   day**. Lit rooms have activity; amber reception light means someone needs
   you. Under **Weather**, pick **Rain**, then **No weather** to clear it.
   Your browser remembers both choices.

On a phone, buildings stack vertically; tap wherever this guide says hover.
Use **Town calm motion** or your device's reduced-motion setting for still light.

![Town zoomed in to the desks, with thought bubbles naming each working agent's step](./images/herdr-world-desktop-town-steps.png)

### See who needs you

Agents that need you walk to **reception** at the top of their building. The
same marks appear in every view:

| Mark | Meaning |
| --- | --- |
| **!** | Blocked: waiting for your input |
| **?** | Asked you a question |
| **✓** | Finished, not reviewed yet |
| **•** | Working |
| **–** | Idle, or reviewed |

1. Tap **Needs you** in the top bar. A list opens on the left with every
   question, blocked agent and finished task.
2. Answer a question with one of its buttons, or type a reply and press
   Enter. The paperclip attaches a screenshot or file.
3. Tap an agent's name for its Chat and the context behind the question.
4. On a desktop, press **N** to fly to the next thing that needs you;
   **Shift+N** goes back.

While anything needs you, the browser tab shows the count, such as
`(3) Herdr World`, so you notice it from another tab.

> **Finished is not verified.** A **✓** means the agent stopped, not that its
> work is right. [Chapter 5](#daily) shows how to check.

### Open an agent

Tap an agent or its table. Its window opens on **Chat**, with **Terminal**,
**Files** and **Changes** in the selector at the top. On a wide screen it docks
on the right; drag its edge to resize it. [Chat with an agent](#chat) covers
reading and replying.

Prefer the terminal? Set **Menu → Settings → Opening an agent shows** to
**Terminal**.

### Find anything

World has one finder. Press **/**, **Ctrl+F** or **Ctrl+K** (**Cmd+F** or
**Cmd+K** on a Mac), or click the search icon, and type part of a name, a task
or an action such as "new room". Matches light up on the map.

Press **Enter** to fly to the first result and **Enter** again to open it;
**Shift+Enter** opens its terminal. Inside a terminal, press **Ctrl+Alt+K**
(**Cmd+Option+K**) instead.

### The town center and its boards

Tap the domed **town center** at the top of the town for a ring of actions:
**New agent**, **Town master** (your coordinating agent's Chat),
**Buildings**, **Focus**, **Summary**, **Lenses**, **Profiles** and **New
room**. **Buildings** opens Apartments, the Library, the Post office, the
Observatory, Warehouse or University.

Around it you will find:

- **The Town board.** Tap the status chip at the top left to open it; Escape
  or a tap outside closes it. It counts every agent. **Summary** lists who
  needs you, unreviewed work, each host and spend.
- **The FUEL gauges** on the Town board. Each harness shows how much of its
  5-hour and weekly limit is left, read from that harness's own login. Limits
  are per host: each host shows its own account's limits. Hover a gauge for its
  reset time and source; **needs sign-in** means its login has to sign in again.
- **The City expenses billboard.** Estimated cost for today and the last 7
  days. Each building's reception board shows its own share. Dollars are
  estimated from World's built-in prices; see [harness usage](./usage.md).

After 30 minutes or more away, the board starts with **Since you left**: what
is new for you, what finished and what merged.

### Step inside a building

Tap a building or its sign and it opens in place: its front wall fades and
you see inside. It stays open while you zoom or pan. **×** (Close) at the end
of the path at the top leaves at once; **Escape** or the path steps back one
level.

Choose a host in Apartments, Library, Observatory or University; the Hosts
filter controls which hosts appear.

- **Warehouse.** Connect GitHub first; until then its sign opens
  **Integrations**. Inside, your open pull requests sit as crates by status and
  repository. Tap one for its card and **Merge…**; **Merged this week** goes up
  a floor. It reads GitHub from World's computer, but without Git on a remote
  host, rooms there cannot show their branch.
- **Shipyard.** At the town's right edge, the **Shipyard** sign opens every
  project that has a GitHub release as a pier. **Walk the pier** shows its
  releases, what waits since the last one and main's checks. A remote folder
  gets a pier only when its host has Git.
- **Observatory.** A board per harness shows how much of each limit is used,
  when it resets and whether you are on pace. **This week's usage** opens tokens
  by day and what used the most. If usage is unavailable, the Town board says so.
- **Library.** Search the instructions, rules and memory your agents read,
  and press a reader's name to light its books. **Made by agents** keeps past work.
- **Apartments.** Finished agents sleep here, one block per harness and one
  floor per day. Tap a name for its card, **Read history** and **Resume in
  room**. After a runtime restart, **Resume agents** brings away agents back.
- **University.** Choose a host, hire a saved agent or enrol a new one.
  **Set up agents** shows installed harnesses, skills and MCP servers.

The Library, file moves and Chat no longer need Python 3 or scripts on other hosts.

### Rearrange Town

Within a runtime, agents keep running when moved. Between runtimes, idle
agents resume their conversations.
Core rooms and tabs share their layout with the Herdr app. To import an old
World layout, use **Hosts → Manage connections → Publish legacy layout**.

- **Move a table to another room:** zoom in until you see tables, then drag
  one onto another room, even on the other runtime. On a phone, hold it first. From
  the keyboard, focus it and press **M**.
- **Move one agent:** drag it onto another table.
- **Reorder tables:** drag a table onto another table in the same room.
- **Group tables:** drag one onto another and rest a moment, until the label
  says **Group with …**.
- **Move a room:** drag it by its name or wall. **Tidy rooms** (the sparkles
  on a building's sign) puts a building back in order, with **Undo**.
- **Keep a table in place:** in its agent's window, choose
  **⋯ → Pin desk in Town**.
- **Rename or colour a tab:** click the icon beside a terminal's name for
  **Terminal appearance**: name, colour, a short status and an avatar.

Every building has a **+ Add room** doorway. The dashed **+** seat inside a
room starts a new tab or agent there.

### Clear away finished agents

1. Drag an agent you no longer need onto the **bin** at the bottom of the
   screen, or choose **⋯ → Put in bin** in its window.
2. The agent walks out to the nearest bus stop. Nothing is closed yet.
3. Every four minutes a red bus collects whoever is waiting and drives them
   to Apartments. World closes those agents only once they have walked in.

Changed your mind? Open the tray from the bin and choose **Put back** before
they walk into Apartments. **Close now** skips the wait.

**You are done when:** you can find an agent, see what it is doing and open
its window.

![Town at phone width](./images/herdr-world-mobile-town.png)

*These Town pictures show a synthetic crew on two hosts; every name, cost and
step in them is sample data.*

### See one fact across Town: lenses

<a id="town-lenses"></a>

A lens colours every room and desk by one fact.

1. Tap the town center and choose **Lenses**, or press **L**.
2. Press the lens's name, or **‹ ›**, to switch between:
   - **Idle time**: warm is fresh, cold is hours since the agent last worked.
     Who have you forgotten?
   - **Spend**: today's cost per room and desk.
   - **Pull requests**: failing, ready, waiting, draft or merged.
   - **Quests** and **Harness**.
3. Zoom in and hover or tap a desk. The legend says its value in words, such
   as "Idle 3 h 12 m" or "#123 CI failing".
4. Press **✕** or Escape, and Town is back as it was.

**You are done when:** you found the coldest room and the desk with a failing
pull request.

## 3. Work with your agents

### Chat with an agent

<a id="chat"></a>

Chat shows an agent's conversation, read from the agent's own record rather
than from terminal text.

1. **Read** from the bottom. Scroll up for older messages.
2. **See what it is doing now.** The bar at the top shows its status, its task
   and how long it has been at it. The tool call running now sits at the end,
   with a timer.
3. **Open a tool row** to see what it did: the edit's diff, a test run's
   result, or the end of a command's output.
4. **Reply** in the box at the bottom. Enter adds a line; the paper plane, or
   **Ctrl+Enter** (**Cmd+Enter**), sends. The paperclip attaches files. Type
   **/** for the agent's own commands.
5. **Check the receipt** under your message. It reads **Sent, not seen in the
   transcript** until the agent's record shows your words.
6. **Answer the agent's prompts.** When Claude Code or Codex asks for
   permission or asks a question, Chat shows a card with each option. Read it,
   then pick one. Anything Chat cannot answer safely, it sends you to the
   **Terminal** for.
7. **Stop**, or Esc pressed twice, interrupts the agent.

> Chat reads Claude Code, Codex, Pi and several other agents. When it cannot
> find a conversation it says why and offers a fix. See the
> [Chat guide](./CHAT.md).

**You are done when:** you sent an agent a message and its receipt shows the
message reached the transcript.

![Town with an agent window docked on Chat, showing its report on a README change](./images/herdr-world-desktop-chat.png)

![An agent's Chat on a phone](./images/herdr-world-mobile-chat.png)

### Start a new agent from a profile

<a id="new-agent"></a>

A **profile** is a ready-made agent: a name, a harness and model, a role,
skills, a first brief and a look in Town.

1. Open **Menu → Settings → Agent profiles**. Pick a starter (Reviewer,
   Builder, Designer or FirstMate), or choose **New profile**.
2. Work through **Who**, **Brain**, **Skills & tools**, **Brief** and
   **Look & sound**, then **Save**. In the brief, `{{task}}` becomes the task
   you type at launch.
3. Open **New agent**: from the town center, with **Ctrl+K**, or with the
   dashed **+** seat in a room.
4. Type a task and tap your profile. To get a plain shell instead, choose
   **Terminal**.
5. World creates the tab, starts the agent and sends the brief. In Town, the
   new agent walks in and sits down at its desk.

Sign in to the harness on its computer first. For the Herdr TUI, the
launcher can open a login tab; core sign-in uses a terminal.

**You are done when:** your new agent answers in its own tab, dressed the way
you chose.

### Hear who needs you

<a id="chimes"></a>

1. Open **Menu → Settings → Chimes and who plays them** and tap **Needs
   you**, **For you** and **Finished** to hear each chime. On devices that should stay quiet, turn off
   **Play chimes on this device**.
2. Under **Town master**, choose your coordinating agent and tap
   **Make Town master**. Its chime is a sound of its own.
3. Tap anywhere in World once: browsers play sound only after a tap.
4. To quiet this device in one click, switch **Menu → Chimes** off. Its
   notifications then stay silent too; switch it on to hear them again.

**You are done when:** an agent finishing in another tab chimes, and a toast
names it.

### Come back after a break

When your phone puts World in the background or the connection drops, your
windows and drafts stay where they were. Controls wait until the connection is
back, and nothing you typed is sent twice. If a terminal says
**Terminal is not receiving output**, choose **Retry terminal**.

### Let agents use World

<a id="agent-cli"></a>

Agents can work with World too: colour and pin their own cards, report
results, and ask you questions.

1. On the computer where the agent runs, install World's guide for it:

   ```bash
   herdr-world integration install claude
   ```

   Use `codex` or `pi` for those agents, or use
   **Menu → Settings → Agent integrations**.

2. Start a new agent session. It can now ask you something:

   ```bash
   herdr-world ask "Ship it?" --options yes,no --wait
   ```

3. The question appears in **Needs you** and at reception with **?**. Answer
   it, and the agent carries on.
4. An agent can also show you something: `herdr-world open view board` opens
   Board in the World page you used last.

The complete command list, and crew groups such as Pods and Teams, are in
[the agent CLI reference](../openspec/specs/world-surfaces/needs-you/notes.md#agent-cli-herdr-world---skill) and
[Groups](../openspec/specs/world-surfaces/groups/notes.md#groups).

## 4. Board and Desk

### Board: cards and notes for your agents

<a id="board"></a>

Board shows the same hosts, workspaces and tabs as cards on a pin board,
beside your own notes. World saves the notes, so your phone and desktop show
the same board.

1. Choose **Board**. Each host is a dashed zone, each workspace a card, and
   each tab a smaller card around it. A working agent's card pulses.
2. Scroll or pinch to zoom; drag empty board to pan.
3. Drag a workspace card, and its tabs follow. The sparkle button tidies the
   board, with **Undo**.
4. Tap a tab to open its agent's window, as in Town. **Next** opens the next
   agent that needs you.
5. Double-click (on a phone, double-tap) empty board to pin a note and type.
6. Drag the note's red dot onto an agent's card to string them together.
7. Select the note and choose **Send to …**. World checks the same agent is
   still in that pane, then sends the note once.

Board shares Town's bin, **Needs you**, lenses (press **L**) and
**Since you left**. Dragging a tab onto another workspace moves it there for
real, so Board asks first.

**You are done when:** you pinned a note and strung it to an agent. Read the
target before you press **Send**.

![Board with one host zone: room cards linked to agent and terminal cards, with steps, a question, finished work and expenses](./images/herdr-world-desktop-board.png)

![Board close-up of a note strung to an agent](./images/herdr-world-mobile-board.png)

### Follow pull requests and tickets

1. Press **Work** in Board's bottom-right controls.
2. Your GitHub pull requests appear in columns: **In review**, **Fixing**,
   **Green**, **Ready to merge** and **Merged**. **Tickets** shows your Jira
   tickets and assigned issues.
3. Each card names the agents working on it. Tap one to jump to it.
4. Open a pull request for its checks and reviews. **Merge…**, **Close…** and
   **Mark ready…** ask first and say exactly what will happen.

Nothing shows? Open **Menu → Settings → Sources**. Sign in to GitHub with
`gh auth login` as the user that runs World, or add your Jira site and an API
token.

### Desk: a queue of what needs you

<a id="desk"></a>
<!-- Keep old Graph exercise links working after the Graph view was retired. -->
<a id="graph"></a>

Desk lists the same agents by what they need from you, not by where they are.

1. Open **Desk**. Start with **Needs you** (blocked agents), then
   **To review** (finished turns), then **In flight** (running work).
2. Open a card to read its Chat, or check its terminal, files and changes. On
   a wide screen it opens beside the list, and **J** and **K** move between
   agents.
3. Once you have checked the work, choose **Mark reviewed**. Every browser
   sees the mark; **Undo** takes it back.

> **Mark reviewed** records that you looked. It does not commit anything or
> prove the work is right.

**You are done when:** you can find the same agent in Town, Board and Desk.

### Arrange windows

- **− Minimize** hides a window. On a desktop, **Open windows** brings it back;
  on a phone, tap its chip at the bottom.
- **⋯ → Fit right** puts a window beside the view at full height.
- On a phone one window fills the screen, and **Back** returns to the view.
- Closing a window never stops the agent.

### Workspaces, tabs, panes and worktrees

| Name | What it is | In this tutorial |
| --- | --- | --- |
| Workspace | A working environment, usually one project folder | Your project |
| Tab | A layout inside a workspace | A documentation tab |
| Pane | One terminal inside a tab | The agent on the left, a shell on the right |
| Worktree | Another checkout of the same Git repository | A separate branch for a second task |

> **Panes share files.** Two panes in the same folder edit the same checkout.
> For parallel changes, use worktrees ([chapter 6](#workflow)).

## 5. Check what the agent changed

<a id="daily"></a>

### Give the agent a small task

1. Open the project shell you made in chapter 1.
2. Run your agent CLI there, such as `claude` or `codex`.
3. Paste this prompt, read it, and send it. Model usage may cost money.

   ```text
   Read this project's README and add a short first-run example.
   Check the project's actual commands first; do not invent flags.
   Modify only the README. Do not install dependencies, commit, or push.
   When finished, explain what changed and what you have not actually verified.
   ```

4. Watch its status: working, then blocked (it needs you) or done.
5. Open the agent's **Chat** and read its explanation.

**You are done when:** you found the agent's explanation, not just the last
line of its terminal.

### Read the file, then the diff

1. Open **Files** and find `README.md`. Switch between **Preview** and
   **Source** to check both its formatting and its text.
2. Open **Changes** and read the README's added and removed lines.
3. Find the command the agent added, and check it really exists in the
   project.

![Board Inspector previewing the demo guide](./images/herdr-world-desktop-files.png)

![Board Inspector showing the README section the agent added](./images/herdr-world-desktop-changes.png)

**You are done when:** you can point at the new lines and you have checked the
command.

### Send precise feedback

1. In **Changes**, click a line number (or drag across several) and write a
   comment, such as "Use the dev command in package.json."
2. Check your comments in the review panel.
3. Choose the agent's pane. World puts your feedback in its input box.
4. Read the message there and press Enter yourself.

**You are done when:** the agent received feedback that points at exact lines.

### Take care with Git actions

**Changes** separates staged, unstaged, untracked and conflicted files, and
**Against branch** compares with another branch. This exercise needs no
commit; to commit, follow your project's usual checks in a shell.

> **Discard unstaged changes…** loses changes and **Delete untracked file…**
> deletes files.
> Confirming is not a backup: when unsure, cancel.

### Ask Ranger about your workspaces

<a id="ranger"></a>

Ranger is World's assistant for questions about your workspaces.

1. Open **Ranger**, choose a model (or **Claude Code**), and allow the
   workspaces it may read.
2. Ask a question. While it answers, press Enter or **Steer** to adjust the
   answer in progress, or Alt+Enter (**Option+Enter**) or **Queue** to send
   your message once it finishes.

See [Ranger](../openspec/specs/workspace-assistant/notes.md#ranger-and-workspace-tools) for scheduled tasks and
permissions.

## 6. Parallel work and your phone

<a id="workflow"></a>

### Give each parallel task its own worktree

Panes in the same folder edit the same files. For two tasks at once, give each
its own worktree: a separate checkout and branch of the same repository.

1. For the Herdr TUI, choose **Worktree Lifecycle** on the workspace.
   For core, open the room's **Worktrees… → Create**.
2. Create and open a worktree. It starts from origin's default branch,
   without your uncommitted changes.
3. In its terminal, run `pwd` and `git status` to confirm the folder and
   branch before you start an agent there.

> A repository's `paseo.json` hooks run its own code when worktrees are created
> or removed. If you do not trust them, turn them off under **Worktree hooks**
> first. See [worktree hooks](../openspec/specs/world-surfaces/inspector/notes.md#paseo-worktree-hooks).

**You are done when:** each task has its own folder and its own changes to
review.

### Continue from your phone

First set up [Tailscale and Serve](#tailscale) in chapter 7. On a phone,
`127.0.0.1` means the phone itself, not your computer.

1. On your computer, open **Menu → Add a device** (or run
   `herdr-world pair`). Scan the QR code with your phone, or open World's
   HTTPS address on the phone and type the 6-digit code. Then choose your
   agent.
2. Read and reply in **Chat**. In a terminal, tap the keyboard button
   (**Open terminal input**) to type with the phone keyboard; the key rows give you arrows, Esc and Ctrl.
3. Open **Changes** to review the README diff.
4. Adjust the size in **Menu → Settings → Appearance**.
5. Install World as an app:

| Browser or device | Where to install |
| --- | --- |
| iPhone or iPad Safari | Share → Add to Home Screen |
| macOS Safari 17 or later | File → Add to Dock |
| Chrome or Edge | Browser menu → Install app |

**You are done when:** the home-screen icon opens World. Install your World
address, not this tutorial page.

![Mobile Spaces terminal with touch shortcut controls](./images/herdr-world-mobile-spaces.png)

> The app does not work offline and does not keep your computer awake.
> Notifications help, but do not rely on them as alarms.

### Sharing World between browsers

Every browser connected to your World sees and controls the same terminals.
There is no read-only role, so give access only to people you would hand your
terminal to. Each browser keeps its own Hosts filter, drafts and shortcuts.

## 7. Reach World from another device

<a id="networking"></a>

> **Before you start:** To use Visual Studio Code in **Code**, open World at
> `http://localhost:<port>` on the computer running World, or at a trusted
> HTTPS address such as [Tailscale Serve](#tailscale). Plain
> `http://<lan-ip>:<port>` shows **Visual Studio Code needs a secure address**.

Pick the route that matches what you want to do:

| Your goal | Route | What you need |
| --- | --- | --- |
| Use World on the computer running Herdr | Local World | Nothing extra |
| Reach World from your phone, anywhere | Tailscale + Serve | Both devices in one tailnet |
| Use your local World with Herdr on another computer | SSH profile | SSH access; World on Linux or macOS |
| Connect two computers you control, briefly | Tailcat | Tailcat on both computers |

None of these needs router port forwarding. Try your chosen route on your own
network before you rely on it.

### Before you connect anything

- **Anyone who can open World can run commands as you.** Admit only devices
  and people you fully trust.
- **World always asks for a login**, on every address. Sign in with
  `herdr-world open` or **Add a device**, and choose your own password (15
  characters or more) in **Settings → Devices and password** if you
  want one.
- **Use HTTPS or an encrypted tunnel**, and limit who can reach it.
- **Never share** passwords, sign-in links, codes or Tailcat addresses in screenshots,
  issues, chats or config files.

Read [SECURITY.md](../SECURITY.md) for the full model. Do not bind World to
`0.0.0.0` just to reach it from elsewhere: that exposes it to your whole
network.

<a id="tailscale"></a>

### Tailscale and Serve: the everyday choice

**Tailscale** joins your devices in a private network called a tailnet.
**Serve** gives World a private HTTPS address that only your tailnet can open.

```text
Phone (on Tailscale) --HTTPS--> Tailscale Serve --> 127.0.0.1:8787 --> World --> Herdr
```

#### Prepare your devices

1. Install [Tailscale](https://tailscale.com/download) on the computer and on
   your phone, and sign both in to the same tailnet.
2. On the computer, run `tailscale status` and check both devices are online.
3. [Limit access](https://tailscale.com/docs/features/access-control) to the
   people and devices that should reach World on port 443. Check existing
   broad rules before you go on.

#### Share World over Serve

1. Check for an existing Serve setup that you need to keep:

   ```bash
   tailscale serve status
   ```

2. If HTTPS port 443 is free, share World. Approve the certificate link it
   prints the first time:

   ```bash
   tailscale serve --bg --https=443 http://127.0.0.1:8787
   ```

3. Restart World with the HTTPS address Serve printed, without a trailing
   slash:

   ```bash
   HERDR_WORLD_PUBLIC_ORIGIN=https://machine-name.tailnet-name.ts.net \
     herdr-world --host 127.0.0.1 --port 8787
   ```

   Running World as a service? Add that line to its environment file and
   restart it; see [the user service](./DEPLOYMENT.md#user-service).

4. On your phone, with Tailscale on, open that HTTPS address and log in.
5. Run `pwd` in a shell pane to check the terminal answers.

**You are done when:** your phone reaches World over mobile data, and a device
your rules exclude cannot.

> **Use Serve, never Funnel.** Funnel puts World on the public internet.
> Machine names appear in public certificate logs, so avoid sensitive names.

To stop sharing, turn off just this address and check what remains:

```bash
tailscale serve --bg --https=443 off
tailscale serve status
```

`--bg` keeps Serve running, not World, and does not stop the computer
sleeping. For a lasting setup, run World as a
[user service](./DEPLOYMENT.md#user-service).

<a id="ssh"></a>

### SSH: reach a runtime on another computer

#### Option A: your local World, remote runtime

World runs on your computer (Linux or macOS) and controls a runtime on another.

1. Check that plain `ssh workbox` works, where `workbox` is an alias in your
   `~/.ssh/config`. Keep ports, jump hosts and keys there.
2. Start the Herdr TUI or run `hc server start` on that computer.
3. Open **Hosts → Manage connections**. Add an **SSH** profile for the TUI,
   or **Add herdr-core → A Unix host over SSH** (or **A Windows host over
   SSH**) for core; connect to `workbox`.
4. Open the remote project and run `pwd` to confirm the folder.

**You are done when:** your browser controls the remote terminal and files.
Uploads, Git and file actions now happen on that remote computer.

World never stores SSH passwords or keys; OpenSSH handles them. See
[connections](./DEPLOYMENT.md#local-and-ssh-connections).

#### Option B: World already runs remotely

Forward its web port to your computer with SSH (this works on Windows too):

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18787:127.0.0.1:8787 workbox
```

Open `http://127.0.0.1:18787` on that computer and log in. Press Ctrl+C in
the SSH terminal when you are finished.

<a id="tailcat"></a>

### Tailcat: a temporary link between your computers

[Tailcat](https://github.com/tailscale/tailcat#readme) is a separate,
experimental tool from the Tailscale team. It links two computers without a
tailnet or account. Use it only between computers you control, and use
Tailscale for your phone.

> Tailcat makes no stability promises, and this project has not tested this
> example end to end. Check `tailcat --help` on both computers before you
> start.

1. Install Tailcat on both computers from its
   [official instructions](https://github.com/tailscale/tailcat#install).
2. On the computer running World, share only World's port with a new address:

   ```bash
   tailcat serve --key=new 8787
   ```

3. Send the printed `tc…` address to the other computer over a private
   channel. **Treat it like a password.**
4. On the other computer, replace the placeholder and run this. It listens
   only on `127.0.0.1`; do not add `--bind=0.0.0.0`.

   ```bash
   tailcat forward tcREPLACE_WITH_PRIVATE_ADDRESS 18787:8787
   ```

5. Open `http://127.0.0.1:18787` there and log in.
6. When finished, press Ctrl+C in both Tailcat terminals, and check that the
   address no longer works.

**You are done when:** the other computer reaches World without a public
listener, and access stops when both Tailcat processes exit.

#### Tailscale or Tailcat?

| | Tailscale + Serve | Tailcat |
| --- | --- | --- |
| Best for | Everyday access from all your devices | A short-lived link between two computers |
| Who gets in | Your tailnet's rules, then World's login | Whoever has the address, then World's login |
| You look after | Device sign-ins and access rules | The address, versions and stopping it |

## 8. Troubleshoot

<a id="troubleshooting"></a>

### A page will not open

Check one hop at a time, starting closest to World.

1. On the computer running World, check the service answers:

   ```bash
   curl -fsS http://127.0.0.1:8787/healthz
   ```

   If the connection is refused, check World is running and on the expected
   port before you change anything else. (Windows: use `curl.exe`.)

2. Open World on that computer. If the page loads but terminals do not, check
   that Herdr is running and look at the connection error in
   **Manage connections**.
3. Once that works, check the route to your other device: `tailscale status`
   and `tailscale serve status`, the SSH terminal, or both Tailcat processes.
4. If the page loads but typing does nothing, check the right pane is
   selected and the connection is not paused. Try locally to tell a network
   problem from a Herdr one.

**You are done when:** you found which hop failed and fixed only that one.

### Common problems

| What you see | Check first |
| --- | --- |
| `127.0.0.1` on the phone does not open World | That address is the phone itself. Use Serve's HTTPS address. |
| World opens without asking for a login | This browser already has a session. Try a private window. |
| `Address already in use` | World may already run as a service or plugin on 8787. Do not start a second copy. |
| Chat or history is empty over SSH | See the [Chat guide](./CHAT.md) for the agent's transcript requirements. |
| Paste, clipboard or app install does not work | These need HTTPS away from the World computer. Use Serve's HTTPS address. |

For token recovery, restarts and logs, see [deployment](./DEPLOYMENT.md). When
you ask for help, share your World and OS versions, the failing step and
redacted logs.

### Your first round is complete

Check before finishing:

- [ ] I know which workspace, tab and pane receives what I type.
- [ ] I read the actual diff, and I know an agent's "done" is not verification.
- [ ] I know which computer receives file and Git operations.
- [ ] For remote access, I checked who can log in, which address World
  listens on, who the network admits, and how to stop sharing.

**Next time you open World, try one small thing:** find an agent waiting for
you and read one part of its diff.

### Where to go next

- [Features and shortcuts](../openspec/specs/world-surfaces/notes.md): every control, limit and
  shortcut.
- [Installation and deployment](./DEPLOYMENT.md): installs, services,
  connections and settings.
- [Security model](../SECURITY.md): what access to World allows, and how login
  works.
- [Architecture](./ARCHITECTURE.md): how World, Herdr and connections fit
  together.
- [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve),
  [Tailscale access controls](https://tailscale.com/docs/features/access-control)
  and the [Tailcat security model](https://github.com/tailscale/tailcat/blob/main/SECURITY.md).
