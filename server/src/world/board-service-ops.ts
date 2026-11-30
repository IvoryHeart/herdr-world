/** Board operations only the service applies; a browser's patch never may. */
const SERVICE_ONLY_BOARD_OPS = new Set<unknown>([
  "core.layout.remap",
  "agent.rehome",
  "appearance.prune",
  "tab.close",
  "appearance.restore",
  "appearance.relocate",
  "appearance.set",
  "anchor.recipient",
  "spawn.record",
  "relations.prune",
]);

export function isServiceOnlyBoardOp(op: unknown): boolean {
  return SERVICE_ONLY_BOARD_OPS.has(op);
}
