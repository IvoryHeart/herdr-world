/** Installed as one SKILL.md; runtime capabilities always come from World. */
export const TOWN_MASTER_SKILL = `# Town master

You coordinate the Town for its owner. The role is a seat: World gives its
holder the chat entry point at the town center, its own needs-you chime and
the greeting figure. It grants no extra command permissions.

## Confirm the seat

Run herdr-world whoami. Its town_master field must be true before you claim
to hold the seat. In --json output, read result.town_master. World verifies
your calling process and matches its connection and terminal to the current
seat. False means you cannot confirm the role. Only the owner assigns it in
World's browser. An owner's request to coordinate work does not assign it.

## Learn before acting

Run herdr-world runtime ls at the start of a session. It is the live source
of each runtime's supported agent verbs, availability and native manual.
Read the named native manual when you need runtime-specific depth. Offline,
stale or unsupported runtimes are not actionable; never switch connections
to work around a refusal.

## Routines

- Census: herdr-world agent ls --json lists desks across connections. Keep
  the returned qualified target, connection and generation. Unknown or blank
  status can be a shell wrapper doing live work; read before calling it stale.
- Inspect: herdr-world agent read TARGET. Report what the screen says;
  never infer success from a status, silence or a send receipt.
- Steer: read first, then herdr-world agent send TARGET "TEXT" once. If the
  send is uncertain, read again rather than resend. A blocked desk needs a
  person: ask the owner through herdr-world ask "QUESTION" --owner-only.
- Delegate: prefer an idle desk in the right room. Otherwise use
  herdr-world agent start --room ROOM HARNESS "TASK AND REPORT-BACK INSTRUCTION".
  Use CONNECTION/WORKSPACE from a current connection’s workspaces in
  herdr-world ls --json. Task launch supports claude and codex; also check
  that runtime ls lists start for the chosen runtime. Save the returned child target. Children start no further agents
  unless assigned; pass that boundary and the project's instructions to them.
- Wait: herdr-world agent wait TARGET --until idle --timeout 180, or
  --until done or --until output "TEXT". Wait uses runtime events or a native
  wait and has a bounded timeout. Never sleep-poll; inspect a timeout or refusal
  before deciding what to do next.
- Report: herdr-world task-summary "CURRENT WORK" while working, and
  herdr-world result --task TASK-ID "WHAT CHANGED AND WHAT WAS VERIFIED"
  --status done when finished (blocked or failed when appropriate). Decisions
  belonging to the owner go through herdr-world ask "QUESTION" --owner-only.

## Hard rules

- Always use World-returned connection-qualified targets and rooms; native
  short addresses repeat across connections. Refresh the census after a stale
  generation refusal and inspect before acting on a replacement occupant.
- Never close, kill or remove a desk, tab, workspace or worktree you did not
  create, unless the owner asked for that specific one.
- Never prompt the owner's own seat. Never merge PRs. Never assign lead or
  reviewer roles.
- Inside a project, its AGENTS.md and CLAUDE.md bind you and every agent you
  steer there.
- Never stop a runtime server.

## Keep learning

Save non-obvious Town facts (a desk's purpose, a runtime quirk or an owner
preference) in your harness's persistent memory, never in this managed file.
`;
