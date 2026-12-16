# The share's driver lock (share-driver-lock)

## Scope and requirement

A shared container keeps one drivers file
(`/workspace/state/share/drivers.json`), the source of record for who drives
each of its terminals and which agent runs an owner let someone else drive.
Each World reads it on a bounded watch that also renews and releases its own
locks (`server/src/share/drivers/watch.ts`), changes it through World commands
(`server/src/share/drivers/commands.ts`) with the shared rules
(`shared/shareDriverRules.ts`) and compare-and-swap
(`server/src/share/state-file.ts`), and sends input into the container only
while it holds the lock (`server/src/share/drivers/gate.ts`). The requirement
is the `share-world` OpenSpec change (`world-sharing`, decision D9; tasks 0.3
and 5.1).

## Model and replay

`quint/share-driver-lock.qnt` has one terminal, which runs a plain shell or one
of person 1's agent runs, and two people (two Worlds) that each read the file
and then write one change to what they read. Real time passes in steps of
whole watch intervals (20 s). Each World has two clocks of its own, never
compared with the other World's: wall time, which runs on while its computer
sleeps and can be set forward or back while it runs, and elapsed time, which
only moves forward and stands still while its computer sleeps. The model's
steps include a wall-clock jump of one World and a sleep of one World's
computer. The rule checked (R2-C4):

- the driver may send input while both its elapsed and its wall time since
  the read its last confirmed take or renewal began with are under HOLD; a
  wall clock set back counts as not held;
- a lock found out of time on either clock stays dropped until a fresh
  confirmed take or renewal (a waking World checks it first), so a wall
  clock set back later cannot bring it back;
- another World may take the terminal once its own elapsed time has shown
  the same beat for LAPSE; a wall-clock jump never shortens that wait, and
  its own sleep lengthens it.
- only a lock still in time is renewed; one found out of time is taken
  again.

Production (`server/src/share/drivers/holds.ts`, `holdValid`) also drops a
hold whose wall and elapsed ages differ by more than `DRIVE_CLOCK_SLIP_MS`
(2 s). The model leaves that rule out on purpose: it is one more conjunct of
"may send input" and only drops a lock sooner, which the model already allows
at any time (a dropped lock is released or taken again), so every trace it
permits is one the model's weaker rule permits, and the safety invariant
carries over. In the model's whole-interval clocks it would drop the lock on
every jump and sleep, hiding the cases above.

Its safety invariant, checked after every step:

- at most one World may send input;
- a World that may send input is the one the file names;
- person 1's agent is taken or renewed by person 2 only while person 1's
  agreement to that very run stands.

Seventeen named runs pass: anyone takes a plain shell, a second driver is
refused, a released terminal is taken, a vanished driver's lock lapses, a
driver stops before its lock can lapse, a renewed lock never lapses, one of two
racing takes wins, another person's agent needs its owner's agreement, an
agreed agent is driven, a withdrawn agreement is not renewed, a later run needs
its own agreement; and on the clocks: a jump of only the other World's wall
clock past the lapse does not let it take over while the driver still holds,
the driver's own forward jump ends its lock, ordinary expiry is followed by a
valid takeover, a driver whose computer slept past the lapse wakes without
its lock (and a later set-back does not restore it), a World whose own
computer slept waits its own elapsed time, and then takes over. The gate runs
three seeds of 2,000 simulated runs of up to 30 steps. Four model controls
must give a counterexample, each at a named seed: `CAS = false` (a take
written over a newer file), `LAPSE = 2` (a lock lapses before its holder
stops), `ELAPSED = false` (every wait on wall time alone: a forward jump of
the other World's wall clock takes over early) and `WALL = false` (holding on
elapsed time alone: a driver that slept wakes still holding after another
took over).

`quint/share-driver-lock.ts` replays all seventeen runs through two Worlds'
real commands, watches and input check on one fake shared container that
answers the real file scripts, each World on its own injected wall and
elapsed clock (`elapsed` beside `now` in the share ports). It also checks that
the model's HOLD and LAPSE are the real `DRIVE_HOLD_MS` and `DRIVE_LAPSE_MS`.
Every step asserts the write's exact answer (stored, a policy refusal, a stale
view or a compare-and-swap conflict; a transport failure is never expected),
the driver the file names as tracked from the scenario's own outcomes, input
authority after each landed take or renewal, and who may send input where
the model says so. Three production mutants must each be rejected at a named
step after setup: a take of a terminal someone drives, another person's agent
driven without agreement, and an input check that refuses everything.

## Limits

Sampling, not exhaustive. The lock is coordination between Worlds: a person
who uses the share's account directly is outside it and outside this model.
The model has one terminal, no scopes and no lost write answers; those are
covered by `server/src/share/drivers/drivers.test.ts`. It assumes a wall clock
is not set back while its computer sleeps, before World checks its lock on
waking: such a set-back by as long as the sleep is indistinguishable from no
sleep with the clocks available to World. Jumps are whole watch intervals. An
agent run that replaces another in the same terminal is noticed at the
driver's next read (within 20 s), so input sent in between reaches the new
run. The real container scripts are exercised against a scratch folder by
`server/src/share/tasks/file.test.ts` (with a stand-in lock on hosts without
`flock`), not inside the image by the gate.
