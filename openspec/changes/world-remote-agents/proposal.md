## Why

World can start, steer and hear back from agents only on the runtime it talks to
directly, and only as one World. The owner wants more: from the World on one
computer, start a Claude agent on another computer's herdr-core, steer it, and
get its asks and results in Needs you. For example, the Linux World starts an
agent in the Mac's copy of a project.

The owner has one rule for his data: all of it on every machine, with friction
only at setup. The target is full sync between his Worlds. Step 1, this change,
stores nothing new on the remote computer.

herdr-core (`hc`) already links machines. `hc run --on mac` starts a terminal on
the Mac whose parent is a terminal here. The Mac can send to a terminal here that
started one of its own. The linking computer can run programs on the Mac with
`machine.exec` and put files next to its terminals. World should use these
instead of building its own network.

Messages must name agents and Worlds, not hc terminals. hc addresses such as
`mac/t7` are today's transport only. World already writes `agent://` addresses
for Pods. This change makes World an implementation of the `agent` URI draft
([draft-narvaneni-agent-uri-04](https://datatracker.ietf.org/doc/html/draft-narvaneni-agent-uri-04)),
so World-to-World routing (World nodes) can later carry the same messages
without users noticing.

## What Changes

- **Agent verbs on any connected host.** `herdr-world agent start | send | read |
  wait | ls` work on a connection on another computer. A start names
  `--connection`, then `--project` or `--cwd`, a harness or profile, and a task.
  It takes the same path as the browser's Start agent, and World's history
  records who started what, where and why.
- **Linking computers at setup.** Adding a connection to another computer also
  links World's hc to it (`hc machine add`), so nothing asks again later.
- **Launch through hc with a parent.** World starts the agent through the hc
  core on its own computer, `on` the target machine, with a native parent:
  World's own *line terminal* when the owner starts it, or the calling agent's
  terminal when an agent starts it. The launcher can then wait for its children
  and hear when they block, fail or exit.
- **A line for asks and results that stores nothing remotely.** The agent
  reports to the World whose interface launched it. A remote agent's
  `herdr-world ask` and `herdr-world result` keep a signed entry in the memory of
  the running command and ring World's line terminal with a doorbell that carries
  no content. World collects the entry with its own hc call on that computer,
  checks the signature and the sending process, records it in its own store,
  shows it in Needs you and acknowledges it. Answers go back to the waiting
  command or are typed, with attachments. When the line is down, the entry waits
  in memory for the hold time, one hour by default and a setting. Nothing
  uncertain is replayed.
- **Agent URIs that follow the draft.** World names itself
  `agent://w-<id>.world.internal` and each agent
  `agent://w-<id>.world.internal/a-<id>`. The old Pod form
  `agent://<connection-id>/<name>` is still read and is rewritten when saved.
- **Projects with locations.** A project is identified by its git remote, or by
  a folder on a host when it has none. A project has locations: (connection,
  folder). `--cwd` always works.
- **Permissions.** The owner can start anywhere. A verified agent can start on
  its own computer, and on another computer only where that connection allows
  it. Secrets, environment and files never leave a host. Only the task, the
  folder path, answers with their attachments, and the agent's own asks and
  results travel.
- **hc compatibility by capability.** World reads each core's protocol
  generation, version, methods and features, and each linked machine's version.
  It supports protocol generation 1 with the methods it needs. A version range is
  recorded per connection for display and tests, not as a gate.
- **Full sync between Worlds, designed as step 2.** Every World is to hold all of
  the owner's data. Section 9 of the design gives the sync model:
  - what replicates;
  - origin and writer per record;
  - conflict rules;
  - the history ledger as the sync log;
  - transport over the same hc lines;
  - pairing and trust at setup.
  This change builds step 1 so that step 2 adds no user-visible change. Step 2
  is its own change.
- **Lessons for the draft.** World needs some things draft -04 does not cover:
  private authorities, transport-neutral messages, launch-scoped instance keys,
  agent moves, pulled delivery and one owner with several authorities. They
  stay a list. Draft text comes after implementation.

## Capabilities

### New Capabilities

- `world-remote-agents`: agent verbs across hosts, the hc launch with a parent,
  the ask/result line and its verification, agent URIs, projects with locations,
  permissions and hc capability checks.

### Modified Capabilities

- `herdr-core-runtime`: World-started core terminals may now carry a native
  parent and a launch identity when they are started on a linked machine.

## Impact

Design only: no code, schema or data changes in this PR. It builds on the active
`world-agent-cli` change (PRs #1389, #1507 and #1508, parked) and on the agent
records in `world-agent-identity`. The design says what changes in each.

Storage: no new table. Projects, launches and the World node ID are entities and
facts in `world.sqlite`, the store the single-model plan approved. Nothing new is
stored on the remote computer. Every new fact gets a catalog entry. Step 2 adds
fields to `ledger_changes` entries (Q15). Vault secrets never sync (Q16).
The hold time is one new shared setting in `settings.json`, with a catalog
entry.

The questions and their answers are in [questions.md](questions.md).
