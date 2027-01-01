/** `herdr-world --skill`: the agent guide to the World CLI (cli/world.ts). */
export const WORLD_SKILL = `# herdr-world: change Herdr World from an agent

Herdr World shows your Herdr panes as Town desks and Board cards. These
commands let you arrange them, ask the owner questions and report results.
World installs this guide automatically; remove it with
herdr-world integration uninstall <harness>. It does not start World or Herdr.
Run them inside your Herdr pane or herdr-core terminal: World reads
HERDR_PANE_ID, or finds the core terminal your process runs in, and checks
that you really run there. Without either, or where World cannot check,
your changes are marked unverified. Board changes have history and
conditional undo for card/layout actions. Registry element writes use revisions
and have no CLI history/undo. Groups keep the latest 128 changes with the sender claim
and its reported/inferred basis (unknown when absent), including deletion;
this recent attribution is not a complete audit and has no CLI undo.

## Start here: communicate your work

- Ask when you need a decision: herdr-world ask "Which option?" --owner-only
  --options a,b --wait. The owner answers at reception in World. Keep the
  returned ask ID; herdr-world ask get ID retrieves a saved answer later.
  herdr-world ask ls lists your retained questions, newest first.
- Report a finished or blocked task: herdr-world result --task TASK-42
  "What changed and what was verified" --status done --pr 12. Use blocked
  or failed honestly. Results are durable reports; result ls lists them.
- Show the owner a file (a screenshot, report or export): herdr-world share
  shot.png --caption "Before vs after". It appears in your conversation in
  World's Chat, pictures inline. World keeps a temporary copy, so the owner
  can open it even where the file's own path doesn't reach (on a phone, say);
  a path in your reply opens only where the owner can reach that file. Your
  harness's own send-file tool reaches only its own client. Only an agent in
  a Herdr pane or herdr-core terminal on the computer World runs on can
  share; World refuses others. share ls lists what you shared and whether it expired.
- Say what you are doing now: herdr-world task-summary "Checking the login fix".
  This sets an expiring label for your exact current Herdr agent session,
  shown on your desk/card. Keep it under 80 characters and omit secrets.
  The default lifetime is 15 minutes; --ttl-ms changes it (up to 24 hours).
  Report again when the task changes; it expires automatically, with no
  --clear command. It needs HERDR_PANE_ID or --pane ID and talks to Herdr.
- After starting a child pane, run herdr-world stamp CHILD_PANE PARENT_PANE,
  or have the child run herdr-world spawned-by PARENT_PANE. This records
  display-only parentage so World groups the team; it grants no authority.
  Stamp and task-summary accept --session NAME for a separate Herdr session.

ask and result use the running local World service. task-summary and stamp
write pane metadata through Herdr; they do not require the World service.

## Examples

    herdr-world whoami
    herdr-world ls --json
    herdr-world usage --window 7d --group-by agent --json
    herdr-world spawned-by w1:p3                  # the pane that started you
    herdr-world colour set me teal                # your tab's colour
    herdr-world colour reset workspace:w2
    herdr-world board card pin me 120,80          # pin your card at a point
    herdr-world board card move tab:w1:t2 --by=-40,0     # use = for negatives
    herdr-world board card unpin me
    herdr-world board card group me --with pane:w1:p3
    herdr-world board card ungroup me
    herdr-world town desk move me --onto tab:w1:t1 --herdr
    herdr-world ask "Ship the fix now?" --options yes,no --wait
    herdr-world ask "Which host?" --owner-only --wait --timeout 600
    herdr-world ask "Task 7 is stuck. What next?" --key task:7:stuck --owner-only
    herdr-world ask ls --json
    herdr-world ask withdraw q-example
    herdr-world ask withdraw --key task:7:stuck
    herdr-world result --task FM-42 "Fixed the login race" --pr 12 --status done
    herdr-world task-summary "Verifying the login fix"
    herdr-world stamp w1:p4 w1:p3
    herdr-world history --actor w1:p2
    herdr-world undo c-lq3x9-4
    herdr-world pod create Chat
    herdr-world pod add Chat agent://connection-a/builder
    herdr-world pod reviewers Chat agent://connection-a/reviewer
    herdr-world pod now Chat "Review first" "Ship"
    herdr-world group list --kind room --json

## Targets

  me             your pane (and its tab, for cards and colours)
  pane:ID        a pane, e.g. pane:w1:p2
  tab:ID         a tab (a Town desk, a Board card), e.g. tab:w1:t2
  workspace:ID   a workspace (a Town room)

Targets are on your own host; add --connection ID for another one.

## Commands

  whoami | ls | history [--actor A] [--limit N] | undo CHANGE
  usage [--window today|7d] [--group-by agent|project|room|day|run] [--json]
         read numeric usage and observed status time; missing values are unknown.
         JSON limits are per host and harness: each host reports its own
         account's 5-hour and weekly limits, or needs_sign_in.
         --connection ID --generation N qualifies --pane ID or --room ID.
         --fixture runs an offline synthetic example; see usage --help.
  board card move TARGET --by DX,DY     nudge (a pinned card's pin moves)
  board card pin TARGET X,Y | unpin TARGET
  board card group TARGET --with TARGET | ungroup TARGET
  board card colour TARGET COLOUR|default
  board element types|list [--json]
  board element put KIND ID --title TITLE [--at X,Y] [--rev REV] [--json]
         document: --text TEXT, or --connection ID --workspace ID --path PATH
         memory: --connection ID --workspace ID [--path PATH] (MEMORY.md default)
         log: --connection ID --workspace ID --path PATH [--agent-ref ID]
         link: --url HTTP_URL (stored only; no fetch or iframe)
  board element read ID [--generation N] [--path CHILD] [--json]
         project sources need the named connection's current generation from
         ls --json: choose a current: true row; use its connection_id, generation
         and workspaces[].workspace_id. Refresh ls after a generation refusal;
         a memory directory accepts a relative child path. Reads cap at 64 KiB.
  board element delete ID --rev REV [--json]
         removes only the reference; list returns the revision needed to edit/delete.
  colour set TARGET COLOUR | colour reset TARGET
         colours: red orange yellow green teal blue purple pink
  town desk move TARGET --onto TARGET|--last --herdr
         changes Herdr's tab order, so it needs --herdr; World cannot undo it
  ask "QUESTION" [--key CAUSE] [--options a,b,c] [--owner-only] [--wait [--timeout S]]
  ask get ID [--wait] | ask answer ID "ANSWER" | ask withdraw ID|--key CAUSE
         New asks from a verified local Linux or macOS caller with a supported bound
         Chat session can receive the saved answer there without --wait.
         Right before typing, World checks only the runtime-reported foreground
         group leader's executable basename, ignoring arguments and children.
         Shells, REPL interpreters, editors/pagers, ssh, sudo/su, database clients,
         tmux/screen/zellij and docker receive nothing. Reception says Not sent;
         Copy answer and herdr-world ask get ID keep the saved answer available.
         Other executable names are allowed without original-session matching.
         MCP helpers and all children are ignored; a shell inside a live harness
         is a known limit. With no runtime foreground information (macOS, remote
         cores, TUI without process info), this check preserves prior behavior.
         Older, unverified and unsupported asks keep answers for ask get.
         An owner answer may end with "Attached files:" and one absolute path
         per line: files the owner attached, stored temporarily; open them.
         Possible pane sends are never retried automatically. The owner can
         close delivery or authorize a possible duplicate in Reception.
         Successful stdout output acknowledges the exact answer as its verified
         original asker; a lost acknowledgement may still cause duplicate output.
         another verified agent may answer, never the asker; --owner-only
         questions are answered only by the owner in World
         --key deduplicates one cause for your verified occupant. Withdraw
         your own cause when it clears; repeats then may create a fresh ask.
         --key withdrawal recovers a lost ask ID without creating a question.
         Withdrawal follows your verified connection and stable terminal across
         runtime restarts or session changes, never another terminal. Answer
         delivery and acknowledgements still require the original recipient.
         A withdrawn --wait returns withdrawn, not an invented answer;
         one the owner dismissed returns dismissed, and its --key stays
         closed, like an answered one, until you withdraw it.
         The service commits a question and its owner-alert intent to
         world.sqlite, then sends through the captured Herdr connection.
         JSON "recorded" is true when kept, false when rejected, and null
         when a lost reply leaves recording unknown. "notified" carries
         Herdr's reply (null when a repeated cause sent no new alert).
         Exit 6 (not_delivered) keeps the ID: no alert is confirmed yet.
         "retrying": true means World scheduled a temporary-failure retry
         with backoff; don't add a retry loop. Closing the ask cancels it.
         At the open-question cap (20 per verified terminal, shared for
         unverified callers; 500 overall), question_cap exits 3 without an
         owner alert. Wait until a question closes; do not retry in a loop.
         Refused asks preserve their reason, exit 3 and send no fallback alert.
         Unsupported platforms say caller verification is unavailable on this platform.
         For service or transport failures, the CLI still alerts via
         your Herdr, names the failure, and exits 1. A lost service reply
         can therefore produce a harmless duplicate owner alert.
         ask get ID --json exposes delivery evidence, including uncertain
         interrupted alerts. Retrieve answers with ask get or --wait.
         Automatic pane delivery without --wait is a planned follow-up;
         uncertain pane sends must never auto-replay.
  ask ls [--json]
         lists your verified terminal's retained questions, newest first,
         including answered and withdrawn ones (owner dismissals say dismissed).
         Each entry has id, state, age_ms and the question's first line.
         Like result ls, text output is one JSON object per line, or (none);
         --json (also the default when piped) keeps the normal reply envelope.
         Use ask ls to list questions; ask list creates nothing and gives a hint.
         Single command words (ls, list, get, answer, withdraw, acknowledge,
         help), ignoring case and surrounding spaces, cannot be whole questions.
  result --task ID "SUMMARY" [--pr N] [--status done|blocked|failed]
  result ls [--task ID]
  share FILE... [--caption TEXT]
         copies up to 10 named files into World's upload store (same size
         limit and expiry as answer attachments) and shows them in your Chat.
         Regular files only: no folders, no symbolic links. Only an agent in
         a Herdr pane or herdr-core terminal on World's own computer can
         share; others are refused.
  share ls  the files you shared, newest first, shared or expired
  task-summary "TEXT" [--pane ID] [--ttl-ms MS] [--session NAME]
         short, expiring current-task label for the exact Herdr agent session
  spawned-by PARENT_PANE   stamp your pane as spawned by PARENT_PANE
         (display-only Herdr pane metadata, so no --herdr)
  stamp CHILD_PANE PARENT_PANE
         the same stamp, written by a harness that started CHILD_PANE
  group create NAME --kind pod|team [--open-pr-limit N]
  group list [--kind pod|team|room|desk] [--json|--markdown] | group show GROUP
  group add GROUP AGENT [--role builder|lead|reviewer]
  group remove GROUP AGENT
  group lead GROUP AGENT | group reviewers GROUP [AGENT...]
  group now GROUP [ITEM...] | group delete GROUP --yes
  group import FILE --yes [--connection ID] [--mapping JSON]
         one-time Pod table import, no overwrite or file synchronization
         mapping is {"table name":"agent://CONNECTION/ENCODED_NAME"}
  group promote TEAM --name POD_NAME --mapping JSON
         complete explicit [{from:{connection_id,terminal_id},to:"agent://...",
         roles:["builder"]}] mapping, preserving the group ID
         pod/team aliases mean group with --kind pod/team

## Groups

Use a group ID or an unambiguous name. AGENT is an actual Herdr agent name,
agent://CONNECTION/ENCODED_NAME, pane:ID, terminal:ID or verified me. A Pod
keeps away addresses; duplicate live matches are ambiguous, never guessed.
Teams use terminal refs on one host. Rooms and desks are projected from
Herdr and never stored; create/delete/roles are refused (use Herdr's verbs).
Adding to a Room or Desk needs --herdr and one compatible current agent.
A Room add moves the WHOLE DESK: the CLI prints every affected agent before
acting. A Desk add moves one pane. --allow-close-room additionally consents
to closing the last desk's source room. The same Town move queue, generation
checks and observed Board following apply. Results say Done, Partly done,
Not done or Unknown with confirmed locations. Never automatically retry
Unknown. These moves cannot be undone by World.

Membership edits are available to agents. Setting or removing lead/reviewer
roles is owner/FirstMate-only by CREW RULE, including add/remove/promote.
World cannot authenticate that identity; sender claims do not authorize it.
Lead and builder together are exclusive to one Pod; reviewer may span Pods.
Transferring an exclusive role requires --replace --yes, never silently
displaces it, and preserves other roles. PR counts come from current source
links and the Pod's limit defaults to 2; excess is a warning, not a gate.
PR action verbs remain browser UI/RPC only.

For one-time migration, import a table with Pod, Lead, Builders, Reviewers and
optional Now columns. Names must resolve uniquely on the chosen connection;
map away or annotated names explicitly to agent:// addresses. The whole table
is atomic: missing/ambiguous names, role conflicts or existing Pod names refuse
it without partial edits. Limits: 48000 characters, 32 rows, existing member
and Now caps. Afterwards World owns the roster; export with group list --kind
pod --markdown. This is a human rendering, not a full Board backup or two-way
sync. Edit through the CLI; never reimport to update existing Pods.

The CLI never merges PRs or exposes PR actions. It does not directly delete
Herdr panes, tabs or workspaces; moving the last pane can close an empty tab
or, with explicit consent, its room.

## Point the owner at something

herdr-world open <kind> <id> shows the owner one part of World in the World
page they used last (--all: every page) and prints a link that does the
same; --print prints only the link. It never changes anything. Kinds: agent
(--chat, --terminal or --files), room, question, library, doc, view,
settings (of a place of the town, such as observatory). Name the
element as World does, or by pane:ID, tab:ID, workspace:ID, an ask ID or a
Library entry ID; an ambiguous name is refused with its matches. open doc
<path> shows a document you wrote (Markdown with its pictures, HTML, an
image, a PDF or text) in a window that follows the file; it must be in a
room's folder or your working folder.

    herdr-world open agent Rowan --chat
    herdr-world open question q-example
    herdr-world open doc docs/plan.md
    herdr-world open library made-example --print

## If you hold the Town master seat

Only the owner makes an agent Town master, in World's browser (Settings →
Chimes and who plays them → Town master → Make Town master); World then marks
that agent's terminal with the world_master token (herdr pane get
"$HERDR_PANE_ID" or hc get on your terminal shows it). Never write the token
yourself. The seat lets you oversee the Town for the owner; it grants no
authority beyond what your task allows.

World has three control planes; use each for its own kind of target:
  herdr-world   World itself: ls, open, ask, result, usage, Board, Town.
  herdr         the Herdr TUI: panes like w1:p1; agent list|read|prompt|wait|start,
                pane read|split. Read herdr --skill before your first write.
  hc            herdr-core: terminals like t9d; ls|read|send|wait|run --bg|events.
                Read hc --skill before your first write.
Read desktop views through World:
- herdr-world ls --json returns contract_version (currently 1), revision, relations,
  teams, pull_requests, desk_columns and per-pane actions (id, label, why).
  Additive fields retain the contract version; removals or changed meanings raise it.
  It never returns request/report/question text or terminal lines.
- herdr-world ls --after REVISION --wait-ms 30000 --json holds one request until a
  change, or returns unchanged:true on timeout. Maximum 30 seconds; disconnect
  cancels it. Start the next wait with the returned revision, including via hc exec.
- herdr-world board show --json reads positions, folds, notes, strings, drawings,
  placed elements and zones without fetching sources or changing agents.
- herdr-world agent move TARGET DESTINATION --json moves its whole desk; use
  pane move TARGET DESTINATION for plain terminals. Names must resolve uniquely;
  qualify with CONNECTION#GENERATION/pane:ID and CONNECTION#GENERATION/room:ID.
  Use --expected-room ROOM_ID to retain the room you read. The last desk refuses
  until --allow-close-room confirms closing its room. Cross-runtime/host and stale
  moves refuse; unknown outcomes must be read again, never automatically retried.
  The JSON address contains replacement tab and pane IDs. This is desk placement,
  separate from migrating a running agent between runtimes.

herdr-world ls --json lists hosts, their runtimes (kind herdr or herdr-core)
and desks; take each desk's plane and connection from there. Short addresses
are not unique across hosts. Never retry a write on another plane or
connection.

The routine:
- Census: herdr-world ls --json, then usage --json for per-host limits.
- Inspect before you act: read the agent's screen or transcript first.
- Steer with one message. When unsure whether it landed, read again; never
  resend blindly.
- Delegate to an existing idle desk, else start one, then herdr-world stamp
  CHILD PARENT so World shows the team.
- Wait with hc wait or herdr agent wait; never sleep-poll.
- Report with task-summary, result and ask --owner-only, and show the owner
  the place with herdr-world open.

Never close or kill what you did not create, never prompt the owner's seat,
never stop a runtime server, never merge pull requests or hand out lead or
reviewer roles, and keep private data out of messages. The project's own
agent rules still bind you.

## Reaching the owner

Use herdr-world ask from your own pane; no other channel. Ask, then move on
or --wait. Do not prompt the owner's seat, send Herdr custom notifications,
edit shared runbooks/configuration, or substitute issue comments for asking.
Your question waits at reception with ?, first in Town's Needs you list.
The owner answers there, or dismisses it without an answer; --wait hands
either back to your process. Ask through the service's own port, never a
dev proxy, or World cannot verify your pane.
Withdraw your own open ask once its cause clears.

## Output and exit codes

JSON when stdout is not a terminal, or with --json:
  {"ok":true,"actor":{...},"result":...}
  {"ok":false,"code":"refused","error":"..."}
Exit 0 ok, 1 failure or service unavailable, 2 usage, 3 refused, 4 not
found, 5 --wait timed out, 6 ask recorded but no one was alerted.

The CLI talks only to a World service on this machine (loopback), which it
finds from its service settings, with a CLI token derived from the service's
signing secret; that token cannot log a browser in. HERDR_WORLD_URL (a
loopback URL) and HERDR_WORLD_TOKEN reach another local instance.
`;
