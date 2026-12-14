// The driver lock of a share's terminal (openspec share-world, D9; tasks 0.3
// and 5.1): one terminal in the container's drivers file, and two Worlds
// (people 1 and 2) that each read the file and then write a change to what
// they read, with compare-and-swap on its revision. Time passes in ticks of
// one watch interval (20 s). A World measures only its own waits, so no two
// clocks are compared: the driver's World may send input for HOLD ticks after
// the read its last confirmed take or renewal began with; the other may take
// the terminal once it has seen the same beat for LAPSE ticks.
// The terminal runs a plain shell (run 0) or one of person 1's agent runs.
//
// Required: at most one World may send input, and the file names it; another
// person's agent is taken or renewed only under its owner's agreement to that
// very run.
// Negative controls: LAPSE = 2 lets a second World in before the first has
// stopped; CAS = false lets a take land over a newer file.
// The adapter (share-driver-lock.ts) replays the scenarios below through the
// real rules (shared/shareDriverRules.ts), commands, watch and input check
// (server/src/share/drivers/) of two Worlds on one fake container.
module share_driver_lock {
  pure val CAS = true
  pure val HOLD = 3
  pure val LAPSE = 6
  pure val PEOPLE = Set(1, 2)
  pure val OWNER = 1
  pure val MAXREV = 8
  pure val RUNS = 2
  // Ages past this are alike.
  pure val OLD = 9

  // driver 0: nobody. `beat` is new with every take and renewal. `agreed` is
  // the run person 2 may drive (0: none).
  type File = { driver: int, beat: int, forRun: int, agreed: int }
  pure val START: File = { driver: 0, beat: 0, forRun: 0, agreed: 0 }

  var file: File
  var rev: int
  // What runs in the terminal now.
  var running: int
  // What each World last read: the file, its revision and how long ago that
  // read began (revision -1: nothing held).
  var seen: int -> File
  var seenRev: int -> int
  var readAge: int -> int
  // How long each World has seen the newest beat it knows.
  var sightAge: int -> int
  var sightBeat: int -> int
  // How long ago each World's lock was confirmed (-1: it has none).
  var hold: int -> int
  // Ghost: a take or renewal of person 1's agent that person 1 did not agree to.
  var notAgreed: bool

  pure def older(age: int): int = if (age < 0 or age >= OLD) age else age + 1

  // The rules World applies (shared/shareDriverRules.ts).
  def mayDrive(f: File, p: int): bool =
    running == 0 or p == OWNER or f.agreed == running
  def lapsed(f: File, p: int): bool =
    sightBeat.get(p) == f.beat and sightAge.get(p) >= LAPSE
  def maySend(p: int): bool = hold.get(p) >= 0 and hold.get(p) < HOLD

  action init = all {
    file' = START, rev' = 0, running' = 0,
    seen' = PEOPLE.mapBy(p => START),
    seenRev' = PEOPLE.mapBy(p => -1),
    readAge' = PEOPLE.mapBy(p => 0),
    sightAge' = PEOPLE.mapBy(p => 0),
    sightBeat' = PEOPLE.mapBy(p => -1),
    hold' = PEOPLE.mapBy(p => -1),
    notAgreed' = false,
  }

  action tick: bool = all {
    readAge' = PEOPLE.mapBy(p => older(readAge.get(p))),
    sightAge' = PEOPLE.mapBy(p => older(sightAge.get(p))),
    hold' = PEOPLE.mapBy(p => older(hold.get(p))),
    file' = file, rev' = rev, running' = running, seen' = seen,
    seenRev' = seenRev, sightBeat' = sightBeat, notAgreed' = notAgreed,
  }

  // Person 1's next agent run starts in the terminal.
  action start: bool = all {
    running < RUNS,
    running' = running + 1,
    file' = file, rev' = rev, seen' = seen, seenRev' = seenRev,
    readAge' = readAge, sightAge' = sightAge, sightBeat' = sightBeat,
    hold' = hold, notAgreed' = notAgreed,
  }

  action read(p: int): bool = all {
    seen' = seen.set(p, file),
    seenRev' = seenRev.set(p, rev),
    readAge' = readAge.set(p, 0),
    sightAge' = if (sightBeat.get(p) == file.beat) sightAge else sightAge.set(p, 0),
    sightBeat' = sightBeat.set(p, file.beat),
    file' = file, rev' = rev, running' = running, hold' = hold, notAgreed' = notAgreed,
  }

  // One compare-and-swap write of `changed` by `p`, whose lock is then `held`.
  action write(p: int, changed: File, held: int, drives: bool): bool = all {
    seenRev.get(p) >= 0,
    rev < MAXREV,
    not(CAS) or seenRev.get(p) == rev,
    file' = changed,
    rev' = rev + 1,
    seen' = seen,
    seenRev' = seenRev.set(p, -1),
    hold' = hold.set(p, held),
    notAgreed' = (notAgreed or (drives and not(mayDrive(file, p)))),
    running' = running, readAge' = readAge, sightAge' = sightAge, sightBeat' = sightBeat,
  }

  action take(p: int): bool = {
    val f = seen.get(p)
    all {
      f.driver == 0 or f.driver == p or lapsed(f, p),
      mayDrive(f, p),
      write(p, { ...f, driver: p, beat: rev + 1, forRun: running }, readAge.get(p), true),
    }
  }

  action renew(p: int): bool = {
    val f = seen.get(p)
    all {
      f.driver == p, hold.get(p) >= 0,
      f.forRun == running, mayDrive(f, p),
      write(p, { ...f, beat: rev + 1 }, readAge.get(p), true),
    }
  }

  action release(p: int): bool = {
    val f = seen.get(p)
    all {
      f.driver == p,
      write(p, { ...f, driver: 0, forRun: 0 }, -1, false),
    }
  }

  action agree: bool = {
    val f = seen.get(OWNER)
    all {
      running != 0,
      write(OWNER, { ...f, agreed: running }, hold.get(OWNER), false),
    }
  }

  action withdraw: bool = {
    val f = seen.get(OWNER)
    all {
      f.agreed != 0,
      write(OWNER, { ...f, agreed: 0 }, hold.get(OWNER), false),
    }
  }

  action step = {
    nondet p = PEOPLE.oneOf()
    any { tick, start, read(p), take(p), renew(p), release(p), agree, withdraw }
  }

  val oneDriver = not(maySend(1) and maySend(2))
  val recorded = PEOPLE.forall(p => maySend(p) implies file.driver == p)
  val safety = oneDriver and recorded and not(notAgreed)

  // Scenarios (quint test). Each names the property it shows.
  run shellTakenByAnyoneTest =
    init.then(read(2)).then(take(2))
      .expect(file.driver == 2 and maySend(2) and safety)

  run secondDriverRefusedTest =
    init.then(read(1)).then(take(1)).then(read(2)).then(take(2)).fail()

  run releasedThenTakenTest =
    init.then(read(1)).then(take(1)).then(read(1)).then(release(1))
      .then(read(2)).then(take(2))
      .expect(maySend(2) and not(maySend(1)) and safety)

  run vanishedDriverLapsesTest =
    init.then(read(1)).then(take(1)).then(read(2))
      .then(6.reps(_ => tick))
      .then(read(2)).then(take(2))
      .expect(maySend(2) and not(maySend(1)) and safety)

  run driverStopsBeforeLapseTest =
    init.then(read(1)).then(take(1)).then(read(2))
      .then(3.reps(_ => tick))
      .expect(not(maySend(1)))
      .then(read(2)).then(take(2)).fail()

  run renewedNeverLapsesTest =
    init.then(read(1)).then(take(1)).then(read(2))
      .then(3.reps(_ => tick)).then(read(1)).then(renew(1)).then(read(2))
      .then(3.reps(_ => tick)).then(read(2)).then(take(2)).fail()

  run takeRaceOneWinsTest =
    init.then(read(1)).then(read(2)).then(take(1)).then(take(2)).fail()

  run agentNeedsAgreementTest =
    init.then(start).then(read(2)).then(take(2)).fail()

  run agreedAgentDrivenTest =
    init.then(start).then(read(1)).then(agree).then(read(2)).then(take(2))
      .expect(maySend(2) and file.forRun == 1 and safety)

  run withdrawnNotRenewedTest =
    init.then(start).then(read(1)).then(agree).then(read(2)).then(take(2))
      .then(tick).then(read(1)).then(withdraw)
      .then(read(2)).then(renew(2)).fail()

  run nextRunNotAgreedTest =
    init.then(start).then(read(1)).then(agree).then(read(2)).then(take(2))
      .then(tick).then(start).then(read(2)).then(renew(2)).fail()
}
