module claude_tap_lock {
  // Four suspension boundaries, two processes, one comparable reset window.
  // Percentages can drop after a reset; receive-time order still cannot regress.
  // Death is irreversible. Age alone gives no authority to reclaim a live PID.
  pure val STEAL_LIVE = false
  var reset: bool
  var times: List[int]
  var preparedAt: int
  var boundary: int
  var stopped: bool
  var pc: int
  var contended: bool
  var owner: int
  var prepared: int
  var checked: bool
  var fresh: bool
  var commits: List[int]
  action init = {
    nondet pause = 0.to(3).oneOf()
    nondet dies = Set(false, true).oneOf()
    nondet drops = Set(false, true).oneOf()
    all { boundary' = pause, stopped' = dies, pc' = 0, contended' = false,
      owner' = 0, prepared' = 0, checked' = false, fresh' = false, commits' = [20],
      reset' = drops, times' = [0], preparedAt' = 0 }
  }
  val readingAt = times[times.length() - 1]
  val aUsed = if (reset) 100 else 22
  val bUsed = if (reset) 11 else 23
  val atBoundary = (boundary == 0 and pc == 0) or (boundary == 1 and pc == 1)
    or (boundary == 2 and pc == 3) or (boundary == 3 and pc == 4)
  action contender = {
    // B acquires only an unowned lock or one whose process is confirmed dead.
    val admitted = owner == 0 or stopped or STEAL_LIVE
    all {
      not(contended), atBoundary,
      commits' = if (admitted) commits.append(bUsed) else commits,
      times' = if (admitted) times.append(2) else times,
      owner' = if (admitted) 0 else owner,
      pc' = if (stopped) 5 else pc, contended' = true,
      boundary' = boundary, stopped' = stopped, prepared' = prepared, checked' = checked,
      reset' = reset, preparedAt' = preparedAt, fresh' = fresh,
    }
  }
  action acquireRead = all {
    pc == 0, not(atBoundary) or contended,
    owner' = 1, prepared' = aUsed, preparedAt' = 1, fresh' = readingAt <= 1, pc' = 1,
    boundary' = boundary, stopped' = stopped, contended' = contended, checked' = checked, commits' = commits,
    reset' = reset, times' = times,
  }
  action prepare = all {
    pc == 1, not(atBoundary) or contended, pc' = 2,
    boundary' = boundary, stopped' = stopped, contended' = contended, owner' = owner,
    prepared' = prepared, checked' = checked, commits' = commits,
    reset' = reset, times' = times, preparedAt' = preparedAt, fresh' = fresh,
  }
  action check = all {
    pc == 2, checked' = owner == 1, pc' = 3,
    boundary' = boundary, stopped' = stopped, contended' = contended, owner' = owner, prepared' = prepared, commits' = commits,
    reset' = reset, times' = times, preparedAt' = preparedAt, fresh' = fresh,
  }
  action publish = all {
    pc == 3, not(atBoundary) or contended,
    // No second check here: exclusive ownership must cover the rename itself.
    commits' = if (checked and fresh) commits.append(prepared) else commits,
    times' = if (checked and fresh) times.append(preparedAt) else times, pc' = 4,
    boundary' = boundary, stopped' = stopped, contended' = contended, owner' = owner, prepared' = prepared, checked' = checked,
    reset' = reset, preparedAt' = preparedAt, fresh' = fresh,
  }
  action release = all {
    pc == 4, not(atBoundary) or contended, owner' = 0, pc' = 5,
    boundary' = boundary, stopped' = stopped, contended' = contended, prepared' = prepared, checked' = checked, commits' = commits,
    reset' = reset, times' = times, preparedAt' = preparedAt, fresh' = fresh,
  }
  action retry = all {
    pc == 5, commits' = commits.append(bUsed), times' = times.append(3), pc' = 6,
    boundary' = boundary, stopped' = stopped, contended' = contended, owner' = owner, prepared' = prepared, checked' = checked,
    reset' = reset, preparedAt' = preparedAt, fresh' = fresh,
  }
  action done = all {
    pc == 6, pc' = pc, boundary' = boundary, stopped' = stopped, contended' = contended,
    owner' = owner, prepared' = prepared, checked' = checked, commits' = commits,
    reset' = reset, times' = times, preparedAt' = preparedAt, fresh' = fresh,
  }
  action step = any { contender, acquireRead, prepare, check, publish, release, retry, done }
  val safety = commits.length() == times.length()
    and times.indices().forall(i => i == 0 or times[i] >= times[i - 1])
}
