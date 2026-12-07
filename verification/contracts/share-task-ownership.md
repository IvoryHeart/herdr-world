# Share task ownership and handover (share-task-ownership)

## Scope and requirement

A shared container keeps one tasks file (`/workspace/state/share/tasks.json`),
the source of record for the share's tasks, owners, offers, helpers and runs.
Each World reads it on a bounded watch (`server/src/share/tasks/watch.ts`) and
changes it only through World commands (`server/src/share/tasks/commands.ts`)
and task-bound launches (`server/src/share/tasks/runs.ts`), applying the shared
rules (`shared/shareTaskRules.ts`) to the task it has just read and writing
with compare-and-swap on the file's digest (`server/src/share/tasks/file.ts`,
`server/src/share/tasks/update.ts`). The requirement is the `share-world`
OpenSpec change (`world-sharing`, decision D6; tasks 0.3, 2.5 and 2.6).

## Model and replay

`quint/share-task-ownership.qnt` has one task, two people (two Worlds) that
each read the file and then write one change to what they read, and run
processes that start when a claim lands and can end at any time. Its safety
invariant, checked after every step:

- the task has one owner, and the owner changes only when the person it was
  offered to accepts;
- an owner never changes while a run is going;
- two accounts never run the task at once, and every live run is recorded;
- a run is the owner's own, or a helper's recorded as help.

Eight named runs pass: a handover lands only when accepted, accept is refused
while a run is going, accept lands after the run ends and World clears it, a
stale accept is refused, help is recorded as help, a helper who did not choose
help is refused, a second claim is refused, and a person the task was not
offered to cannot accept. The gate runs three seeds of 2,000 simulated runs of
up to 20 steps. The model control (`CAS = false`: a World writes over a newer
file) must give a counterexample.

`quint/share-task-ownership.ts` replays all eight runs through two Worlds'
real task commands, run claims and watches on one fake shared container that
answers the real tasks-file scripts with the same compare-and-swap rule. Two
production mutants must be rejected: accept while a run is going, and a second
run claimed while one is going.

## Limits

Sampling, not exhaustive. One task and two people are modelled; more tasks are
independent entries in one file under the same compare-and-swap, covered by
unit tests. Create and remove are covered by unit tests
(`server/src/share/tasks/commands.test.ts`), not the model. The real container
scripts (flock, sha256sum, git worktree) are exercised by a manual Docker
check, not by the gate.
