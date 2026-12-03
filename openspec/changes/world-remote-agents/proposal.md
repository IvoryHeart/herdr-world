## Why

World can start, steer and hear back from agents only on the runtime it talks to
directly, and only as one World. The owner wants more: from the World on one
computer, start a Claude agent on another computer's herdr-core, steer it, and
get its asks and results in Needs you. For example, the Linux World starts an
agent in the Mac's copy of a project.

herdr-core (`hc`) already links machines. `hc run --on mac` starts a terminal on
the Mac whose parent is a terminal here. Terminals on either side can send to
each other. Documents (`doc.get`/`doc.set`) work on any linked machine, and since
hc 0.1.22 a subscription can name the documents it wants. It hears changes made
on linked machines too. World should use these instead of building its own
network.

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
- **Launch through hc with a parent.** World starts the agent through the hc
  core on its own computer, `on` the target machine, with a native parent:
  World's own *line terminal* when the owner starts it, or the calling agent's
  terminal when an agent starts it. The launcher can then wait for its children
  and hear when they block, fail or exit.
- **A line for asks and results.** A remote agent's `herdr-world ask` and
  `herdr-world result` write a signed entry to an hc document on the agent's own
  computer. World hears the change through its hc core, checks the signature
  against that launch, records the ask, shows it in Needs you, and delivers the
  answer with hc's send. When the line is down, entries wait in that document.
  Nothing uncertain is replayed.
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
  folder path and the agent's own asks and results travel.
- **hc compatibility by capability.** World reads each core's protocol
  generation, version, methods and features, and each linked machine's version.
  It supports protocol generation 1 with the methods it needs. A version range is
  recorded per connection for display and tests, not as a gate.
- **World nodes path.** The same signed entries and `agent://` names can later
  travel World to World. Section 9 of the design shows what changes then and
  what stays.
- **Lessons for the draft.** World needs some things draft -04 does not cover:
  private authorities, transport-neutral messages, launch-scoped instance keys,
  and agent moves. They are listed separately for the draft's author.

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
facts in `world.sqlite`, the store the single-model plan approved. Two new kinds
of data live in hc documents on the agent's own computer, and they need the
owner's approval (question Q8). Every new fact and document gets a catalog
entry.

Open questions for the owner are in [questions.md](questions.md).
