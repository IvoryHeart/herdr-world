## Decision

Claude's documented status-line limits contain percentages and reset times but
no per-reading timestamp. Use the existing injected receive time captured after
stdin is read and before lock acquisition. Under the existing process-owned
lock, skip an incoming reading older than the saved observation; preserve both
saved values and time. Equal millisecond receive times follow lock order.

For accepted readings, keep only the existing protection against restoring an
earlier reset window. Do not compare same-window percentages: a drop, large or
small, can be a real reset or correction. Keep the version-1 file schema and
atomic publication/dead-owner recovery unchanged. Existing Claude sessions need
a restart because they retain their launch-time tap program.

## Evidence and limits

Q55 explores all four suspension boundaries for live/dead writers, with rising
and resetting usage. Compare both percentages and receive times with real-file
replay and retain unsafe live-owner-stealing fault controls. Direct tap tests
cover delayed older lower/higher readings and rollover; a real tap-to-collector
case checks that the shared source exposes the reset to every consumer.

Receive time cannot distinguish provider data already cached before the tap
receives it. No source timestamp or reset-magnitude threshold is invented.
