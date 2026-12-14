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
and then write one change to what they read. Time passes in ticks of one watch
interval (20 s); each World measures only its own waits. Its safety invariant,
checked after every step:

- at most one World may send input;
- a World that may send input is the one the file names;
- person 1's agent is taken or renewed by person 2 only while person 1's
  agreement to that very run stands.

Eleven named runs pass: anyone takes a plain shell, a second driver is refused,
a released terminal is taken, a vanished driver's lock lapses, a driver stops
before its lock can lapse, a renewed lock never lapses, one of two racing takes
wins, another person's agent needs its owner's agreement, an agreed agent is
driven, a withdrawn agreement is not renewed, and a later run needs its own
agreement. The gate runs three seeds of 2,000 simulated runs of up to 30 steps.
Two model controls must give a counterexample: `CAS = false` (a take written
over a newer file) and `LAPSE = 2` (a lock lapses before its holder stops).

`quint/share-driver-lock.ts` replays all eleven runs through two Worlds' real
commands, watches and input check on one fake shared container that answers
the real file scripts. It also checks that the model's HOLD and LAPSE are the
real `DRIVE_HOLD_MS` and `DRIVE_LAPSE_MS`. Two production mutants must be
rejected: a take of a terminal someone drives, and another person's agent
driven without agreement.

## Limits

Sampling, not exhaustive. The lock is coordination between Worlds: a person
who uses the share's account directly is outside it and outside this model.
The model has one terminal, no scopes, no lost write answers and no clocks set
back; those are covered by `server/src/share/drivers/drivers.test.ts`. An
agent run that replaces another in the same terminal is noticed at the
driver's next read (within 20 s), so input sent in between reaches the new run.
The real container scripts are not exercised by the gate.
