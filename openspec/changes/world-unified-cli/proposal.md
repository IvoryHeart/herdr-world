## Delivery state

Design only. Nothing in this change is built. It covers the CLI itself:
steps 1 and 2 below are ready to build once the design is merged. Returns and
the wake rule, crews, seats, packs and harness adapters are extensions that
come after the CLI, each in its own change; this one only leaves room for
them.

## Why

World's CLI grew one command at a time. Installation, agent work and reports
share one flat list of 34 words; one action can have three commands (colour,
parentage, groups); `--help` on 14 commands prints the same 299 lines; two
commands are hidden; three write to the runtime around World; and there is no
`agent` command, so an agent that wants to read or message another agent must
know which runtime it is on and learn that runtime's own tool. Callers also
copy numbers World already knows, such as `--generation`.

Agents are World's main CLI users. They need one small grammar that works on
every runtime World is connected to, local or over SSH.

## What Changes

- **One grammar.** A verb, then the thing, then any facts. Every thing has
  one short name, `kind:name@host` (`@host` only when needed; `@me` for
  yourself). Its canonical form is the locator its source of record already
  gives it (a forge URL, a remote URL, an SSH target, a path, a runtime's own
  ID, World's own IDs), and the `agent://` URI for agents; no new scheme.
  Locators holding private hosts, user names or paths stay local. An
  ambiguous name is refused with the matches listed, never guessed. Verbs
  every kind has come first (`ls`, `show`, `set`, `move`), verbs only one
  kind has follow the kind (`agent send`). A command never asks for what
  World knows. One reply shape, with a new exit code 7 for "uncertain: it may
  have happened, read before repeating". One verb list drives help,
  completion, the agent guide and the permission check, and help says in
  plain words what each verb and flag means, when to use it, and gives an
  example (`help ask`).
- **Step 1, agent verbs on every connected runtime.** `ls agents`,
  `agent read` and `agent wait` (read-only), then `agent send`,
  `agent start` and `ask --to` another agent on any host this World is
  connected to (SSH connect as today). Any agent World has verified may use them; no role adds
  power. Each call is bound to one connection and generation and never falls
  back to another. Supersedes #1386 and #1387; keeps the parts of #1389 and
  #1507 that still fit.
- **Step 2, one verb list, new names, short help.** 23 words in four groups
  (Talk, Any thing, Kinds, This computer). Every old name, including those
  the installers and the updater call, and every old address form
  (`pane:`, bare names, plain `me`), is removed after a short phase-out
  that prints "use X instead" and the removal release; those callers switch
  to the new names in the same PR.
- **`ask` and `result` work as they do today**, plus `ask --to`; only
  `ask get` and the two `ls` subcommands move under the new names.
- **Later: extensions**, a few lines each with what the CLI leaves room for:
  agents on computers without World (#1647's line), returns and the wake
  rule, crews and seats, owner grants, packs and rules, harness adapters,
  World sync (deferred; only Worlds this World is not connected to wait for
  it).
- **Owner decisions (12-29)** on release timing, `agent report-parent`,
  `group`, the phase-out and canonical locators, in
  [design.md](design.md#owner-decisions-12-29).

## Capabilities

### New Capabilities

- `world-cli`: the CLI grammar, the one name form and its mapping to each
  source's own locator, privacy of locators, `ask --to`, help that explains meaning, reply shape and exit codes, the one
  verb list, the agent verbs and the phase-out of old names.

### Modified Capabilities

None.

## Impact

- Code (when built): `server/src/verbs/` (the verb list gains help text,
  groups and old names), `server/src/cli/` and a new
  `server/src/features/agent/` feature folder, `server/src/world/` for agent
  resolution, `server/src/world/world-cross-view.test.ts` for `set` and
  `move` facts.
- Storage: none. Steps 1 and 2 add no stored data.
- Docs (when built): the World skill, `docs/agent-development.md`,
  `docs/DEPLOYMENT.md`'s command reference and the capability notes.
- Supersedes the designs in #1835 (`townmaster-cli-redesign`) for the command
  names and `agent report-parent`; #1647 (`world-remote-agents`) still owns
  agent addresses, the line to computers without World, and World sync.
