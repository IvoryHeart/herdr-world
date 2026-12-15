# Share task ownership and handover (share-task-ownership)

## Scope and requirement

A shared container keeps one tasks file (`/workspace/state/share/tasks.json`),
the source of record for the share's tasks, owners, offers, helpers and runs.
Each World reads it on a bounded watch (`server/src/share/tasks/watch.ts`) and
changes it only through World commands (`server/src/share/tasks/commands.ts`)
and task-bound launches (`server/src/share/tasks/runs.ts`), applying the shared
rules (`shared/shareTaskRules.ts`) to the task it has just read and writing
with compare-and-swap on the file's digest (`server/src/share/state-file.ts`,
`server/src/share/tasks/file.ts`). The requirement is the `share-world`
OpenSpec change (`world-sharing`, decision D6; tasks 0.3, 2.5 and 2.6).

## Model and replay

`quint/share-task-ownership.qnt` has one task and two people (two Worlds) that
each read the file and then write one change to what they read. A claim that
lands gets its own claim id and dispatches a launch whose effects arrive
separately: the core creates the terminal (possibly late), the launcher
learns it started, learns that nothing was or will be created, learns its
terminal was stopped, or learns nothing (delivery and cleanup acknowledgement
both lost). The core snapshot Worlds see can lag any number of steps. A
launcher settles its attempt naming its claim id (bind the started terminal,
or give the claim back); any World's watch releases a bound run whose
terminal its snapshot shows ended. Its safety invariant, checked after every
step:

- the task has one owner, and the owner changes only when the person it was
  offered to accepts;
- an owner never changes while a run is recorded or live;
- two accounts never run the task at once, and every live terminal belongs to
  the claim the file records (no premature handover);
- a run is the owner's own, or a helper's recorded as help.

Fifteen named runs pass: a handover lands only when accepted, accept is
refused while a run is going, accept lands after the run ends and World
clears it, a stale accept is refused, help is recorded as help, a helper who
did not choose help is refused, a second claim is refused, a person the task
was not offered to cannot accept; and on launches (R2-E1): a dispatched
launch whose terminal no snapshot shows keeps its claim however long, refuses
a competing claim, and binds its late terminal; an uncertain launch keeps its
claim and refuses an accept; a launch whose stop is confirmed, or which
confirmed nothing was created, gives its claim back. The gate runs three seeds
of 2,000 simulated runs of up to 30 steps. Two model controls must give a
counterexample: `CAS = false` (a World writes over a newer file) and
`EVIDENCE = false` (an unbound claim released when the snapshot shows no live
terminal, standing in for a grace period: the late terminal then runs beside
a new claim).

`quint/share-task-ownership.ts` replays all fifteen runs through two Worlds'
real task commands, run claims and their settlement
(`server/src/share/tasks/runs.ts`, `settleShareTaskRun`) and watches on one
fake shared container that answers the real tasks-file scripts with the same
compare-and-swap rule; the core is a list of terminals published only at
each look. Every step asserts the write's outcome and the task's owner,
offer, helpers and run (who, whether help, which terminal), each tracked from
the scenario's own outcomes. Three production mutants must each be rejected
at a named step after setup: accept while a run is going, a second run
claimed while one is going, and an accept answered stored without changing
the owner.

## Limits

Sampling, not exhaustive. The model's claim id is the tasks file's
`run.claim` (a random id a bind or end must match). A task written before its
worktree exists (`creating`, settled later) is not modelled: it has no run
until it is settled, and its settlement is covered by
`server/src/share/tasks/commands.test.ts`. One task and two people are
modelled, with one launch attempt in flight per person; more tasks are independent entries in
one file under the same compare-and-swap, covered by unit tests. Create and
remove are covered by unit tests (`server/src/share/tasks/commands.test.ts`),
not the model. A launch whose outcome stays unknown and whose terminal never
shows keeps the task claimed until its launcher settles it: safety is kept
at the cost of that task's progress. Matching a bind or release to its claim
id (rather than a timestamp) is checked by `server/src/share/tasks/runs.test.ts`.
The real write script is exercised by `server/src/share/tasks/file.test.ts`
against a scratch folder (a stand-in lock on hosts without `flock`), and two
production callers that read the same digest by `runs.test.ts` and
`server/src/share/drivers/drivers.test.ts`; inside the image only by a manual
Docker check.
