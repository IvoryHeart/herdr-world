// Share task ownership and handover (openspec share-world, D6; tasks 0.3
// and 2.6): one task in a shared container's tasks file, and two Worlds
// (people 1 and 2) that each read the file and then write a change to what
// they read. A write is compare-and-swap on the file's revision: it lands
// only if the file is still that version. A claim that lands gets its own
// claim id and dispatches a launch, whose effects arrive separately: the
// core may create the terminal (`create`), the launcher may learn it started
// (`deliver`), that nothing was or will be created (`refuse`), that its
// terminal was stopped (`stop`), or nothing at all (`lose`: delivery and
// cleanup acknowledgement lost). The core's snapshot that Worlds see
// (`look`) can lag any number of steps behind.
//
// Required: one owner; the owner changes only when the person it was
// offered to accepts, and never while a run is going; two accounts never run
// the task at once, and every live terminal belongs to the recorded claim; a
// run is the owner's own, or a helper's recorded as help. A dispatched
// attempt is released only on evidence: its launcher's confirmation that no
// terminal was created or that its terminal was stopped, or, once bound, a
// snapshot showing its terminal ended. A bind or release names its claim id
// and lands only on that claim.
// Negative controls: CAS = false writes over a newer file, so a stale accept
// or a second claim can land; EVIDENCE = false lets a World release an
// unbound claim when its snapshot shows no live terminal (a grace period
// standing in for evidence), so a late terminal runs beside a new claim.
// Bound: one launch attempt in flight per person.
// The adapter (share-task-ownership.ts) replays the scenarios below through
// the real rules (shared/shareTaskRules.ts), run claims and their settlement
// (server/src/share/tasks/runs.ts), the watch (server/src/share/tasks/
// watch.ts) and compare-and-swap writes of two Worlds on one fake container.
module share_task_ownership {
  pure val CAS = true
  pure val EVIDENCE = true
  pure val PEOPLE = Set(1, 2)
  pure val ACTS = Set("offer", "accept", "decline", "withdraw", "help", "claim", "claimHelp")
  pure val MAXREV = 8

  // `claim`: the current claim's id (0: none); `bound`: its terminal is
  // recorded.
  type Task = {
    owner: int, offer: int, helpers: Set[int],
    runBy: int, runHelp: bool, claim: int, bound: bool,
  }
  pure val START: Task = {
    owner: 1, offer: 0, helpers: Set(), runBy: 0, runHelp: false, claim: 0, bound: false,
  }

  // A person's launch attempt: its claim id (0: none yet); its terminal
  // ("none" not created yet, "live", "ended", "never": confirmed it will not
  // be); what its launcher knows ("idle", "pending", "started", "failed",
  // "stopped", "uncertain", "settled").
  type Attempt = { claim: int, term: str, known: str }
  pure val NO_ATTEMPT: Attempt = { claim: 0, term: "never", known: "idle" }

  // The tasks file and its revision.
  var task: Task
  var rev: int
  var attempt: int -> Attempt
  // The newest core snapshot Worlds see: each person's attempt's terminal as
  // it showed then, and that attempt's claim id.
  var shown: int -> str
  var shownClaim: int -> int
  // What each World last read, and the revision it read (-1: nothing held).
  var seen: int -> Task
  var seenRev: int -> int
  // Ghosts: an owner change while a run was live; an owner change by
  // anyone other than the person the task was offered to.
  var handoverDuringRun: bool
  var handoverNotOffered: bool
  var op: str

  pure def other(p: int): int = if (p == 1) 2 else 1
  def live: Set[int] = PEOPLE.filter(p => attempt.get(p).term == "live")

  // The rules World applies to the task it read (shared/shareTaskRules.ts).
  pure def allowed(t: Task, p: int, act: str): bool =
    if (act == "offer") t.owner == p
    else if (act == "accept") t.offer == p and t.runBy == 0
    else if (act == "decline") t.offer == p
    else if (act == "withdraw") t.owner == p and t.offer != 0
    else if (act == "help") t.owner != p and not(t.helpers.contains(p))
    else if (act == "claim") t.runBy == 0 and t.owner == p
    else t.runBy == 0 and t.owner != p and t.helpers.contains(p)

  pure def applied(t: Task, p: int, act: str, id: int): Task =
    if (act == "offer") { ...t, offer: other(p) }
    else if (act == "accept") { ...t, owner: p, offer: 0, helpers: t.helpers.exclude(Set(p)) }
    else if (act == "decline" or act == "withdraw") { ...t, offer: 0 }
    else if (act == "help") { ...t, helpers: t.helpers.union(Set(p)) }
    else { ...t, runBy: p, runHelp: act == "claimHelp", claim: id, bound: false }

  pure def withoutRun(t: Task): Task = { ...t, runBy: 0, runHelp: false, claim: 0, bound: false }

  action init = all {
    task' = START,
    rev' = 0,
    attempt' = PEOPLE.mapBy(p => NO_ATTEMPT),
    shown' = PEOPLE.mapBy(p => "never"),
    shownClaim' = PEOPLE.mapBy(p => 0),
    seen' = PEOPLE.mapBy(p => START),
    seenRev' = PEOPLE.mapBy(p => -1),
    handoverDuringRun' = false,
    handoverNotOffered' = false,
    op' = "init",
  }

  action ghostsStay: bool = all {
    handoverDuringRun' = handoverDuringRun, handoverNotOffered' = handoverNotOffered,
  }

  // A World reads the tasks file.
  action read(p: int): bool = all {
    seen' = seen.set(p, task),
    seenRev' = seenRev.set(p, rev),
    task' = task, rev' = rev, attempt' = attempt, shown' = shown, shownClaim' = shownClaim,
    ghostsStay, op' = "read",
  }

  // A World writes one change to what it read, with compare-and-swap. A
  // claim that lands dispatches its launch.
  action write(p: int, act: str): bool = {
    val id = rev + 1
    val changed = applied(seen.get(p), p, act, id)
    val claims = act == "claim" or act == "claimHelp"
    all {
      seenRev.get(p) >= 0,
      rev < MAXREV,
      allowed(seen.get(p), p, act),
      not(CAS) or seenRev.get(p) == rev,
      not(claims) or attempt.get(p).known == "idle" or attempt.get(p).known == "settled",
      not(claims) or attempt.get(p).term != "live",
      task' = changed,
      rev' = id,
      attempt' = if (claims) attempt.set(p, { claim: id, term: "none", known: "pending" }) else attempt,
      seen' = seen,
      seenRev' = seenRev.set(p, -1),
      shown' = shown, shownClaim' = shownClaim,
      handoverDuringRun' = (handoverDuringRun or (changed.owner != task.owner and (live.size() > 0 or task.runBy != 0))),
      handoverNotOffered' = (handoverNotOffered or (changed.owner != task.owner and task.offer != changed.owner)),
      op' = act,
    }
  }

  // The launch's effects, each in its own step.
  action effect(p: int, changed: Attempt, name: str): bool = all {
    attempt' = attempt.set(p, changed),
    task' = task, rev' = rev, seen' = seen, seenRev' = seenRev,
    shown' = shown, shownClaim' = shownClaim, ghostsStay, op' = name,
  }
  def known(p: int, states: Set[str]): bool = states.contains(attempt.get(p).known)

  // The core creates the attempt's terminal (late, after an uncertain end,
  // too).
  action create(p: int): bool = all {
    known(p, Set("pending", "uncertain")), attempt.get(p).term == "none",
    effect(p, { ...attempt.get(p), term: "live" }, "create"),
  }
  // The launcher learns its terminal started.
  action deliver(p: int): bool = all {
    known(p, Set("pending", "uncertain")), attempt.get(p).term == "live",
    effect(p, { ...attempt.get(p), known: "started" }, "deliver"),
  }
  // The launcher has evidence that nothing was or will be created.
  action refuse(p: int): bool = all {
    known(p, Set("pending", "uncertain")), attempt.get(p).term == "none",
    effect(p, { ...attempt.get(p), term: "never", known: "failed" }, "refuse"),
  }
  // Delivery and cleanup acknowledgement are both lost.
  action lose(p: int): bool = all {
    known(p, Set("pending")),
    effect(p, { ...attempt.get(p), known: "uncertain" }, "lose"),
  }
  // The launcher's kill of its terminal is confirmed.
  action stop(p: int): bool = all {
    known(p, Set("pending", "uncertain", "started")), attempt.get(p).term == "live",
    effect(p, { ...attempt.get(p), term: "ended", known: "stopped" }, "stop"),
  }
  // A live terminal ends on its own.
  action finish(p: int): bool = all {
    attempt.get(p).term == "live",
    effect(p, { ...attempt.get(p), term: "ended" }, "finish"),
  }

  // A newer core snapshot is published.
  action look: bool = all {
    shown' = PEOPLE.mapBy(p => attempt.get(p).term),
    shownClaim' = PEOPLE.mapBy(p => attempt.get(p).claim),
    task' = task, rev' = rev, attempt' = attempt, seen' = seen, seenRev' = seenRev,
    ghostsStay, op' = "look",
  }

  // The launcher settles its attempt on the file, naming its claim id: it
  // binds a started terminal, or gives the claim back on evidence. Either
  // lands only on that claim.
  action settle(p: int): bool = {
    val a = attempt.get(p)
    val mine = task.claim == a.claim
    all {
      known(p, Set("started", "failed", "stopped")),
      rev < MAXREV,
      val binds = a.known == "started"
      all {
        not(binds and mine and task.bound),
        // On another claim (a late bind or release) nothing changes.
        task' = if (not(mine)) task else if (binds) { ...task, bound: true } else withoutRun(task),
        rev' = rev + 1,
        attempt' = attempt.set(p, { ...a, known: if (binds and mine) "started" else "settled" }),
      },
      seen' = seen, seenRev' = seenRev, shown' = shown, shownClaim' = shownClaim,
      handoverDuringRun' = handoverDuringRun, handoverNotOffered' = handoverNotOffered,
      op' = "settle",
    }
  }

  // Any World's watch releases the recorded run it has evidence is over: a
  // bound run whose terminal the snapshot shows ended. Without EVIDENCE, an
  // unbound claim whose launch shows no live terminal is released as well.
  action clear(q: int): bool = {
    val by = task.runBy
    val over = shownClaim.get(by) == task.claim and (
      if (task.bound) shown.get(by) == "ended"
      else not(EVIDENCE) and shown.get(by) != "live"
    )
    all {
      by != 0, over, rev < MAXREV,
      task' = withoutRun(task),
      rev' = rev + 1,
      attempt' = attempt, seen' = seen, seenRev' = seenRev,
      shown' = shown, shownClaim' = shownClaim,
      ghostsStay, op' = "clear",
    }
  }

  action step = {
    nondet p = PEOPLE.oneOf()
    nondet act = ACTS.oneOf()
    any {
      read(p), write(p, act), create(p), deliver(p), refuse(p), lose(p),
      stop(p), finish(p), look, settle(p), clear(p),
    }
  }

  // Two accounts never run the task at once, and every live terminal
  // belongs to the claim the file records.
  val oneRun = live.size() <= 1 and live.forall(p => task.runBy == p and task.claim == attempt.get(p).claim)
  // A run is the owner's own, or a helper's recorded as help.
  val runAllowed = task.runBy == 0
    or (task.runBy == task.owner and not(task.runHelp))
    or (task.helpers.contains(task.runBy) and task.runHelp)
  val safety = oneRun and runAllowed and not(handoverDuringRun)
    and not(handoverNotOffered)

  // A claim by person 1 that started and is bound.
  action started1: bool =
    read(1).then(write(1, "claim")).then(create(1)).then(deliver(1)).then(settle(1))

  // Scenarios (quint test). Each names the property it shows.
  run handoverOnlyWhenAcceptedTest =
    init.then(read(1)).then(write(1, "offer"))
      .expect(task.owner == 1 and task.offer == 2)
      .then(read(2)).then(write(2, "accept"))
      .expect(task.owner == 2 and task.offer == 0 and safety)

  run acceptRefusedWhileRunningTest =
    init.then(read(1)).then(write(1, "offer"))
      .then(started1)
      .then(read(2))
      .then(write(2, "accept")).fail()

  run acceptAfterRunEndsTest =
    init.then(read(1)).then(write(1, "offer"))
      .then(started1)
      .then(finish(1)).then(look).then(clear(2))
      .expect(task.runBy == 0)
      .then(read(2)).then(write(2, "accept"))
      .expect(task.owner == 2 and safety)

  run staleAcceptRefusedTest =
    init.then(read(1)).then(write(1, "offer"))
      .then(read(2))
      .then(read(1)).then(write(1, "claim"))
      .then(write(2, "accept")).fail()

  run helpRecordedAsHelpTest =
    init.then(read(2)).then(write(2, "help"))
      .then(read(2)).then(write(2, "claimHelp"))
      .expect(task.runBy == 2 and task.runHelp and task.owner == 1 and safety)

  run helperWithoutHelpRefusedTest =
    init.then(read(2)).then(write(2, "help"))
      .then(read(2)).then(write(2, "claim")).fail()

  run secondClaimRefusedTest =
    init.then(read(2)).then(write(2, "help"))
      .then(read(1)).then(read(2))
      .then(write(1, "claim"))
      .then(write(2, "claimHelp")).fail()

  run notOfferedCannotAcceptTest =
    init.then(read(2)).then(write(2, "accept")).fail()

  // R2-E1: a dispatched launch whose terminal the snapshot does not show yet
  // keeps its claim, however long; the late terminal is then bound.
  run pendingLaunchKeepsClaimTest =
    init.then(read(2)).then(write(2, "help"))
      .then(read(1)).then(write(1, "claim")).then(look)
      .then(clear(2)).fail()

  run pendingLaunchRefusesSecondClaimTest =
    init.then(read(2)).then(write(2, "help"))
      .then(read(1)).then(write(1, "claim")).then(look)
      .then(read(2)).then(write(2, "claimHelp")).fail()

  run lateTerminalBoundTest =
    init.then(read(2)).then(write(2, "help"))
      .then(read(1)).then(write(1, "claim")).then(look)
      .then(create(1)).then(look).then(deliver(1)).then(settle(1))
      .expect(task.runBy == 1 and task.bound and safety)

  // Delivery and cleanup acknowledgement lost: the claim stays, and nobody
  // else starts or accepts, until the launcher's stop is confirmed.
  run uncertainLaunchKeepsClaimTest =
    init.then(read(1)).then(write(1, "offer")).then(read(1)).then(write(1, "claim"))
      .then(create(1)).then(lose(1)).then(look)
      .then(clear(2)).fail()

  run uncertainLaunchRefusesAcceptTest =
    init.then(read(1)).then(write(1, "offer")).then(read(1)).then(write(1, "claim"))
      .then(create(1)).then(lose(1)).then(look)
      .then(read(2)).then(write(2, "accept")).fail()

  run stoppedLaunchReleasedTest =
    init.then(read(1)).then(write(1, "offer")).then(read(1)).then(write(1, "claim"))
      .then(create(1)).then(lose(1)).then(stop(1)).then(settle(1))
      .expect(task.runBy == 0 and live.size() == 0)
      .then(read(2)).then(write(2, "accept"))
      .expect(task.owner == 2 and safety)

  run failedLaunchReleasedTest =
    init.then(read(1)).then(write(1, "claim")).then(refuse(1)).then(settle(1))
      .expect(task.runBy == 0 and safety)
}
