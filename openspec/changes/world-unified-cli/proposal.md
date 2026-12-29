## Delivery state

Design only. Nothing in this change is built. Steps 1 to 3 below are ready to
build once the design is merged; steps 4 to 6 are listed so the grammar leaves
room for them, and get their own changes. Step 5's crew launches and harness
adapters are designed here already, because the owner asked for them to be
a World mechanism rather than a rule.

## Why

World's CLI grew one command at a time. Installation, agent work and reports
share one flat list of 34 words; one action can have three commands (colour,
parentage, groups); `--help` on 14 commands prints the same 299 lines; two
commands are hidden; three write to the runtime around World; and there is no
`agent` command, so an agent that wants to read or message another agent must
know which runtime it is on and learn that runtime's own tool. Callers also
copy numbers World already knows, such as `--generation`.

Agents are World's main CLI users. They need one small grammar that works on
every runtime World is connected to, local or over SSH, and a way to hand work
over and get the answer back without watching a screen.

## What Changes

- **One grammar.** A verb, then the thing, then any facts. Every thing has
  one short name, `kind:name@host` (`@host` only when needed; `@me` for
  yourself), mirroring the canonical `agent://` URI World stores; an
  ambiguous name is refused with the matches listed, never guessed. Verbs
  every kind has come first (`ls`, `show`, `set`, `move`), verbs only one kind has follow the kind
  (`agent send`). A command never asks for what World knows. One reply shape,
  with a new exit code 7 for "uncertain: it may have happened, read before
  repeating". One verb list drives help, completion, the agent guide and the
  permission check, and help says in plain words what each verb and flag
  means, when to use it, and gives an example (`help ask`). Some grants are owner-only and become a Needs you request.
- **Step 1, agent verbs on every connected runtime.** `ls agents`,
  `agent read` and `agent wait` (read-only), then `agent send` and
  `agent start`. Any agent World has verified may use them; holding the Town
  master seat adds no power. Each call is bound to one connection and
  generation and never falls back to another. Supersedes #1386 and #1387;
  keeps the parts of #1389 and #1507 that still fit.
- **Step 2, one verb list, new names, short help.** 30 words in four groups
  (Talk, Any thing, Kinds, This computer). Every old name, including those
  the installers and the updater call, and every old address form
  (`pane:`, bare names, plain `me`), is removed after a short phase-out
  that prints "use X instead" and the removal release; those callers switch
  to the new names in the same PR.
- **Step 3, returns and the wake rule.** `--task` on `agent send` and
  `agent start` records an assignment: who is owed the answer. When a
  `result` for that task arrives, World wakes the agent that handed the work
  over through the same checked delivery that owner answers use. A wake is
  kept until acted on, capped, sent only when there is news, duplicate-safe by
  per-attempt IDs, and waits in Needs you only when the owed seat has no live
  holder. Matching works per result occurrence, so `blocked` then `done`
  wakes twice, and a result also answers an uncertain handover.
- **Crews through World, not a rule.** `crew start` and
  `agent start --seat seat:CREW/SEAT` are how a lead starts a crew or hands it
  work. The crew's deterministic part (queue, who is owed what, retries,
  pacing, the wake rule) runs once, in World's tick, and today's terminal-run
  crew loop becomes part of it; crew types carry rules and seats only. World
  ships a small adapter per supported harness beside the skill, installed by
  `harness connect`: wake in, report out and a launch guard that refuses
  other launch routes from a crew seat, each marked supported, planned or not
  supported with the reason. Designed here, built in step 5.
- **Later steps, listed only.** Agents on computers without World (#1647's
  line), rules and packs, World sync.
- **Open questions** for the owner, each with a recommendation, in
  [design.md](design.md#open-questions).

## Capabilities

### New Capabilities

- `world-cli`: the CLI grammar, the one name form and its canonical
  mapping, help that explains meaning, reply shape and exit codes, the one
  verb list, the agent verbs, the phase-out of old names, and assignments with
  the wake rule.

### Modified Capabilities

None in this change. Delivering step 3 will add a delta to
`ask-answer-delivery` only if the wake shares its stored rows rather than only
its delivery checks; the design keeps them separate. Delivering step 5 adds a
`world-harness-integration` delta for the harness adapters.

## Impact

- Code (when built): `server/src/verbs/` (the verb list gains help text,
  groups and old names), `server/src/cli/` and a new `server/src/features/agent/`
  feature folder, `server/src/world/` for agent resolution and assignments,
  `server/src/world/world-cross-view.test.ts` for the published facts.
- Storage: step 3 needs one new record, the assignment. It is proposed for
  the existing `world.sqlite` and needs the owner's approval before it is
  built (open question 4). Steps 1 and 2 add no stored data.
- Docs (when built): the World skill and Town master guide, `docs/agent-development.md`,
  `docs/DEPLOYMENT.md`'s command reference and the capability notes.
- Supersedes the designs in #1835 (`townmaster-cli-redesign`) for the command
  names and `agent report-parent`; #1647 (`world-remote-agents`) still owns
  agent addresses, the line to computers without World, and World sync.
