// Share task ownership and handover (openspec share-world, D6; tasks 0.3
// and 2.6): one task in a shared container's tasks file, and two Worlds
// (people 1 and 2) that each read the file and then write a change to what
// they read. A write is compare-and-swap on the file's revision: it lands
// only if the file is still the version that World read. Runs are real
// processes (`live`): a claim that lands starts one, and a process can end at
// any time; any World may then clear the run whose process ended.
//
// Required: one owner; the owner changes only when the person it was offered
// to accepts, and never while a run is going; two accounts never run the task
// at once; a run is the owner's own, or a helper's recorded as help.
// CAS = false is the negative control: a World writes its change over a newer
// file, so a stale accept or a second claim can land.
// The adapter (share-task-ownership.ts) replays the scenarios below through
// the real rules (shared/shareTaskRules.ts) and compare-and-swap writes
// (server/src/share/tasks/) of two Worlds on one fake container.
module share_task_ownership {
  pure val CAS = true
  pure val PEOPLE = Set(1, 2)
  pure val ACTS = Set("offer", "accept", "decline", "withdraw", "help", "claim", "claimHelp", "end")
  pure val MAXREV = 8

  type Task = { owner: int, offer: int, helpers: Set[int], runBy: int, runHelp: bool }

  pure val START: Task = { owner: 1, offer: 0, helpers: Set(), runBy: 0, runHelp: false }

  // The tasks file and its revision.
  var task: Task
  var rev: int
  // The people whose run is a live process now.
  var live: Set[int]
  // What each World last read, and the revision it read (-1: nothing held).
  var seen: int -> Task
  var seenRev: int -> int
  // Ghosts: an owner change while a run was live; an owner change by
  // anyone other than the person the task was offered to.
  var handoverDuringRun: bool
  var handoverNotOffered: bool
  var op: str

  pure def other(p: int): int = if (p == 1) 2 else 1

  // The rules World applies to the task it read (shared/shareTaskRules.ts).
  def allowed(t: Task, p: int, act: str): bool =
    if (act == "offer") t.owner == p
    else if (act == "accept") t.offer == p and t.runBy == 0
    else if (act == "decline") t.offer == p
    else if (act == "withdraw") t.owner == p and t.offer != 0
    else if (act == "help") t.owner != p and not(t.helpers.contains(p))
    else if (act == "claim") t.runBy == 0 and t.owner == p
    else if (act == "claimHelp") t.runBy == 0 and t.owner != p and t.helpers.contains(p)
    // end: the recorded run's process has ended.
    else t.runBy != 0 and not(live.contains(t.runBy))

  pure def applied(t: Task, p: int, act: str): Task =
    if (act == "offer") { ...t, offer: other(p) }
    else if (act == "accept") { ...t, owner: p, offer: 0, helpers: t.helpers.exclude(Set(p)) }
    else if (act == "decline" or act == "withdraw") { ...t, offer: 0 }
    else if (act == "help") { ...t, helpers: t.helpers.union(Set(p)) }
    else if (act == "claim") { ...t, runBy: p, runHelp: false }
    else if (act == "claimHelp") { ...t, runBy: p, runHelp: true }
    else { ...t, runBy: 0, runHelp: false }

  action init = all {
    task' = START,
    rev' = 0,
    live' = Set(),
    seen' = PEOPLE.mapBy(p => START),
    seenRev' = PEOPLE.mapBy(p => -1),
    handoverDuringRun' = false,
    handoverNotOffered' = false,
    op' = "init",
  }

  // A World reads the tasks file.
  action read(p: int): bool = all {
    seen' = seen.set(p, task),
    seenRev' = seenRev.set(p, rev),
    task' = task, rev' = rev, live' = live,
    handoverDuringRun' = handoverDuringRun, handoverNotOffered' = handoverNotOffered,
    op' = "read",
  }

  // A World writes one change to what it read, with compare-and-swap.
  action write(p: int, act: str): bool = {
    val changed = applied(seen.get(p), p, act)
    val claims = act == "claim" or act == "claimHelp"
    all {
      seenRev.get(p) >= 0,
      rev < MAXREV,
      allowed(seen.get(p), p, act),
      not(CAS) or seenRev.get(p) == rev,
      task' = changed,
      rev' = rev + 1,
      // A claim that lands starts its run's process.
      live' = if (claims) live.union(Set(p)) else live,
      seen' = seen,
      seenRev' = seenRev.set(p, -1),
      handoverDuringRun' = (handoverDuringRun or (changed.owner != task.owner and live.size() > 0)),
      handoverNotOffered' = (handoverNotOffered or (changed.owner != task.owner and task.offer != changed.owner)),
      op' = act,
    }
  }

  // A run's process ends (finished, stopped or failed).
  action finish(p: int): bool = all {
    live.contains(p),
    live' = live.exclude(Set(p)),
    task' = task, rev' = rev, seen' = seen, seenRev' = seenRev,
    handoverDuringRun' = handoverDuringRun, handoverNotOffered' = handoverNotOffered,
    op' = "finish",
  }

  action step = {
    nondet p = PEOPLE.oneOf()
    nondet act = ACTS.oneOf()
    any { read(p), write(p, act), finish(p) }
  }

  // Two accounts never run the task at once, and every live run is recorded.
  val oneRun = live.size() <= 1 and live.forall(p => task.runBy == p)
  // A run is the owner's own, or a helper's recorded as help.
  val runAllowed = task.runBy == 0
    or (task.runBy == task.owner and not(task.runHelp))
    or (task.helpers.contains(task.runBy) and task.runHelp)
  val safety = oneRun and runAllowed and not(handoverDuringRun) and not(handoverNotOffered)

  // Scenarios (quint test). Each names the property it shows.
  run handoverOnlyWhenAcceptedTest =
    init.then(read(1)).then(write(1, "offer"))
      .expect(task.owner == 1 and task.offer == 2)
      .then(read(2)).then(write(2, "accept"))
      .expect(task.owner == 2 and task.offer == 0 and safety)

  run acceptRefusedWhileRunningTest =
    init.then(read(1)).then(write(1, "offer"))
      .then(read(1)).then(write(1, "claim"))
      .then(read(2))
      .then(write(2, "accept")).fail()

  run acceptAfterRunEndsTest =
    init.then(read(1)).then(write(1, "offer"))
      .then(read(1)).then(write(1, "claim"))
      .then(finish(1)).then(read(2)).then(write(2, "end"))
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
}
