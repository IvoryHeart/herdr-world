import { publishedHostGrouping } from "../../../../shared/hostGrouping";
import { createDenseSnapshotFixture } from "../../../../web/src/world/browserAcceptanceFixture";
import type { WorldSnapshotResult } from "../snapshot";

/** Storage plans read identical topology; normalize it once, then share it. */
export async function denseBoardSnapshot(): Promise<WorldSnapshotResult> {
  const base = await createDenseSnapshotFixture({
    hostCount: 1,
  }).service.snapshot();
  const template = base.connections[0]!;
  const ids = [
    "alpha",
    "beta",
    ...Array.from({ length: 62 }, (_, index) => `synthetic-${index}`),
  ];
  const connections = ids.map((id, index) => ({
    ...template,
    connection_id: id,
    label: id,
    is_default: index === 0,
  }));
  return {
    ...base,
    connections,
    host_grouping: publishedHostGrouping(
      { connections: ids.map((id) => ({ id, label: id })), core: [] },
      "machine",
      connections,
    ),
  };
}
