// The driver lock of a share's terminal (openspec share-world, D9; tasks 0.3
// and 5.1): one terminal in the container's drivers file, and two Worlds
// (people 1 and 2) that each read the file and then write a change to what
// they read, with compare-and-swap on its revision. Real time passes in ticks
// of one watch interval (20 s). Each World has two clocks of its own, never
// compared with another World's: wall time, which runs on while its computer
// sleeps but can be set forward or back while it is awake, and elapsed time,
// which only moves forward and stops while its computer sleeps. The driver's
// World may send input while both its elapsed and its wall time since the
// read its last confirmed take or renewal began with are under HOLD ticks
// (wall time set back counts as not held); the other may take the terminal
// once its own elapsed time has shown the same beat for LAPSE ticks.
// The terminal runs a plain shell (run 0) or one of person 1's agent runs.
//
// Required: at most one World may send input, and the file names it; another
// person's agent is taken or renewed only under its owner's agreement to that
// very run.
// Negative controls: LAPSE = 2 lets a second World in before the first has
// stopped; CAS = false lets a take land over a newer file; ELAPSED = false
// measures every wait on wall time alone (a World whose wall clock jumps
// forward takes over early); WALL = false holds on elapsed time alone (a
// driver whose computer slept wakes still holding after another took over).
// Assumed: a wall clock is not set back while its computer sleeps (a jump
// happens while the World runs, after it checked its lock on waking); see
// the contract's limits.
// The adapter (share-driver-lock.ts) replays the scenarios below through the
// real rules (shared/shareDriverRules.ts), commands, watch and input check
// (server/src/share/drivers/) of two Worlds on one fake container.
module share_driver_lock {
  pure val CAS = true
  pure val ELAPSED = true
  pure val WALL = true
  pure val HOLD = 3
  pure val LAPSE = 6
  pure val PEOPLE = Set(1, 2)
  pure val OWNER = 1
  pure val MAXREV = 8
  pure val RUNS = 2
  // Ages past this (either way, for wall time) are alike.
  pure val OLD = 12
  // How far a World's wall clock can be set in one step, in ticks.
  pure val JUMPS = Set(-6, -3, -1, 1, 6)

  // driver 0: nobody. `beat` is new with every take and renewal. `agreed` is
  // the run person 2 may drive (0: none).
  type File = { driver: int, beat: int, forRun: int, agreed: int }
  pure val START: File = { driver: 0, beat: 0, forRun: 0, agreed: 0 }

  var file: File
  var rev: int
  // What runs in the terminal now.
  var running: int
  // What each World last read: the file, its revision and how long ago that
  // read began, on its elapsed and its wall clock (revision -1: nothing held).
  var seen: int -> File
  var seenRev: int -> int
  var readAge: int -> int
  var readWall: int -> int
  // How long each World has seen the newest beat it knows, on each clock.
  var sightAge: int -> int
  var sightWall: int -> int
  var sightBeat: int -> int
  // Whether each World holds a lock, and how long ago it was confirmed on
  // each clock.
  var holds: int -> bool
  var hold: int -> int
  var holdWall: int -> int
  // Ghost: a take or renewal of person 1's agent that person 1 did not agree to.
  var notAgreed: bool

  pure def clamp(age: int): int = if (age > OLD) OLD else if (age < -OLD) -OLD else age
  pure def older(age: int, n: int): int = clamp(age + n)

  // The rules World applies (shared/shareDriverRules.ts).
  def mayDrive(f: File, p: int): bool =
    running == 0 or p == OWNER or f.agreed == running
  def lapsed(f: File, p: int): bool =
    sightBeat.get(p) == f.beat
      and (if (ELAPSED) sightAge.get(p) else sightWall.get(p)) >= LAPSE
  pure def within(age: int): bool = age >= 0 and age < HOLD
  // The driver's own lock (server/src/share/drivers/holds.ts).
  def maySend(p: int): bool =
    holds.get(p)
      and (not(ELAPSED) or within(hold.get(p)))
      and (not(WALL) or within(holdWall.get(p)))

  action init = all {
    file' = START, rev' = 0, running' = 0,
    seen' = PEOPLE.mapBy(p => START),
    seenRev' = PEOPLE.mapBy(p => -1),
    readAge' = PEOPLE.mapBy(p => 0),
    readWall' = PEOPLE.mapBy(p => 0),
    sightAge' = PEOPLE.mapBy(p => 0),
    sightWall' = PEOPLE.mapBy(p => 0),
    sightBeat' = PEOPLE.mapBy(p => -1),
    holds' = PEOPLE.mapBy(p => false),
    hold' = PEOPLE.mapBy(p => 0),
    holdWall' = PEOPLE.mapBy(p => 0),
    notAgreed' = false,
  }

  // Everything one World's step leaves alone (its own pieces set apart).
  action clocksStay: bool = all {
    readWall' = readWall, sightWall' = sightWall,
    holds' = holds, holdWall' = holdWall,
  }

  // `n` watch intervals of real time on both computers, awake.
  action pass(n: int): bool = all {
    readAge' = PEOPLE.mapBy(p => older(readAge.get(p), n)),
    sightAge' = PEOPLE.mapBy(p => older(sightAge.get(p), n)),
    hold' = PEOPLE.mapBy(p => older(hold.get(p), n)),
    readWall' = PEOPLE.mapBy(p => older(readWall.get(p), n)),
    sightWall' = PEOPLE.mapBy(p => older(sightWall.get(p), n)),
    holdWall' = PEOPLE.mapBy(p => older(holdWall.get(p), n)),
    file' = file, rev' = rev, running' = running, seen' = seen,
    seenRev' = seenRev, sightBeat' = sightBeat, notAgreed' = notAgreed,
    holds' = holds,
  }
  action tick: bool = pass(1)

  // A World's wall clock is set forward or back while it runs; its elapsed
  // clock is not.
  action jump(p: int, by: int): bool = all {
    readWall' = readWall.set(p, clamp(readWall.get(p) + by)),
    sightWall' = sightWall.set(p, clamp(sightWall.get(p) + by)),
    holdWall' = holdWall.set(p, clamp(holdWall.get(p) + by)),
    file' = file, rev' = rev, running' = running, seen' = seen,
    seenRev' = seenRev, sightBeat' = sightBeat, notAgreed' = notAgreed,
    holds' = holds, readAge' = readAge, sightAge' = sightAge,
    hold' = hold,
  }

  // A World's computer sleeps for `n` watch intervals: its wall clock runs
  // on, its elapsed clock stands still, and it does nothing; the other
  // World runs as usual (its steps during the sleep are the same as after
  // it, since the sleeper does nothing). On waking it checks its lock before
  // anything else, and a lock found out of time stays dropped until a fresh
  // take or renewal: a wall clock set back later cannot bring it back.
  action doze(p: int, n: int): bool = {
    all {
      readAge' = PEOPLE.mapBy(q => if (q == p) readAge.get(q) else older(readAge.get(q), n)),
      sightAge' = PEOPLE.mapBy(q => if (q == p) sightAge.get(q) else older(sightAge.get(q), n)),
      hold' = PEOPLE.mapBy(q => if (q == p) hold.get(q) else older(hold.get(q), n)),
      readWall' = PEOPLE.mapBy(q => older(readWall.get(q), n)),
      sightWall' = PEOPLE.mapBy(q => older(sightWall.get(q), n)),
      holdWall' = PEOPLE.mapBy(q => older(holdWall.get(q), n)),
      holds' = holds.set(p, holds.get(p)
        and (not(ELAPSED) or within(hold.get(p)))
        and (not(WALL) or within(older(holdWall.get(p), n)))),
      file' = file, rev' = rev, running' = running, seen' = seen,
      seenRev' = seenRev, sightBeat' = sightBeat, notAgreed' = notAgreed,
    }
  }

  // Person 1's next agent run starts in the terminal.
  action start: bool = all {
    running < RUNS,
    running' = running + 1,
    file' = file, rev' = rev, seen' = seen, seenRev' = seenRev,
    readAge' = readAge, sightAge' = sightAge, sightBeat' = sightBeat,
    hold' = hold, notAgreed' = notAgreed, clocksStay,
  }

  action read(p: int): bool = {
    val same = sightBeat.get(p) == file.beat
    all {
        seen' = seen.set(p, file),
      seenRev' = seenRev.set(p, rev),
      readAge' = readAge.set(p, 0),
      readWall' = readWall.set(p, 0),
      sightAge' = if (same) sightAge else sightAge.set(p, 0),
      // A wall clock set back starts the wait again.
      sightWall' = if (same and sightWall.get(p) >= 0) sightWall else sightWall.set(p, 0),
      sightBeat' = sightBeat.set(p, file.beat),
      file' = file, rev' = rev, running' = running, hold' = hold, notAgreed' = notAgreed,
      holds' = holds, holdWall' = holdWall,
    }
  }

  // One compare-and-swap write of `changed` by `p`, whose lock is then `held`.
  // `renewed`: the write confirms the lock again from the read it began with.
  action write(p: int, changed: File, held: bool, drives: bool, renewed: bool): bool = all {
    seenRev.get(p) >= 0,
    rev < MAXREV,
    not(CAS) or seenRev.get(p) == rev,
    file' = changed,
    rev' = rev + 1,
    seen' = seen,
    seenRev' = seenRev.set(p, -1),
    holds' = holds.set(p, held),
    hold' = if (renewed) hold.set(p, readAge.get(p)) else hold,
    holdWall' = if (renewed) holdWall.set(p, readWall.get(p)) else holdWall,
    notAgreed' = (notAgreed or (drives and not(mayDrive(file, p)))),
    running' = running, readAge' = readAge, sightAge' = sightAge, sightBeat' = sightBeat,
    readWall' = readWall, sightWall' = sightWall,
  }

  action take(p: int): bool = {
    val f = seen.get(p)
    all {
      f.driver == 0 or f.driver == p or lapsed(f, p),
      mayDrive(f, p),
      write(p, { ...f, driver: p, beat: rev + 1, forRun: running }, true, true, true),
    }
  }

  action renew(p: int): bool = {
    val f = seen.get(p)
    all {
      // A lock found out of time is dropped, not renewed: take it again.
      f.driver == p, maySend(p),
      f.forRun == running, mayDrive(f, p),
      write(p, { ...f, beat: rev + 1 }, true, true, true),
    }
  }

  action release(p: int): bool = {
    val f = seen.get(p)
    all {
      f.driver == p,
      write(p, { ...f, driver: 0, forRun: 0 }, false, false, false),
    }
  }

  action agree: bool = {
    val f = seen.get(OWNER)
    all {
      running != 0,
      write(OWNER, { ...f, agreed: running }, holds.get(OWNER), false, false),
    }
  }

  action withdraw: bool = {
    val f = seen.get(OWNER)
    all {
      f.agreed != 0,
      write(OWNER, { ...f, agreed: 0 }, holds.get(OWNER), false, false),
    }
  }

  action step = {
    nondet p = PEOPLE.oneOf()
    nondet by = JUMPS.oneOf()
    nondet n = Set(1, 2, 3, 6).oneOf()
    any {
      pass(n), start, read(p), take(p), renew(p), release(p), agree, withdraw,
      jump(p, by), doze(p, n),
    }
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
      .then(2.reps(_ => tick)).then(read(1)).then(renew(1)).then(read(2))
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

  // R2-C4: only Dev B's wall clock moves past the lapse; no elapsed time
  // passes, Dev A still holds, and Dev B's take is refused.
  run wallJumpNoTakeoverTest =
    init.then(read(1)).then(take(1)).then(read(2))
      .then(jump(2, 6)).then(read(2))
      .expect(maySend(1) and safety)
      .then(take(2)).fail()

  // The driver's own wall clock jumping forward ends its lock early.
  run driverWallJumpStopsTest =
    init.then(read(1)).then(take(1)).then(jump(1, 6))
      .expect(not(maySend(1)) and safety)

  // Ordinary expiry: real time passes on both computers, and the takeover
  // that follows is valid.
  run elapsedExpiryTakenTest =
    init.then(read(1)).then(take(1)).then(read(2))
      .then(3.reps(_ => tick)).expect(not(maySend(1)))
      .then(3.reps(_ => tick)).then(read(2)).then(take(2))
      .expect(file.driver == 2 and maySend(2) and not(maySend(1)) and safety)

  // The driver's computer sleeps past the lapse: its elapsed clock stood
  // still but its wall clock ran, so on waking it does not hold.
  run sleptDriverWakesWithoutLockTest =
    init.then(read(1)).then(take(1)).then(read(2)).then(doze(1, 6))
      .then(read(2)).then(take(2)).then(jump(1, -6))
      .expect(maySend(2) and not(maySend(1)) and safety)

  // The other computer sleeps: its wait does not count, so it takes over
  // only after its own elapsed time shows the lapse.
  run sleeperWaitsItsOwnTimeTest =
    init.then(read(1)).then(take(1)).then(read(2)).then(doze(2, 6))
      .expect(not(maySend(1))).then(read(2)).then(take(2)).fail()

  run sleeperTakesAfterItsOwnLapseTest =
    init.then(read(1)).then(take(1)).then(read(2)).then(doze(2, 6))
      .then(6.reps(_ => tick)).then(read(2)).then(take(2))
      .expect(maySend(2) and not(maySend(1)) and safety)
}
