/** One egress relay per running container with internet access, and none for any other (openspec share-world, D11). */

import { expect, test } from "bun:test";
import type { ContainerStatus } from "../../containers/placement";
import { PAIR_BOX } from "../../containers/share-container";
import { fakeScheduler } from "../testing/container";
import { createEgressSupervisor } from "./supervisor";
import { fakeInternet, fakeRelay } from "./testing/fakes";

const container = (patch: Partial<ContainerStatus> = {}): ContainerStatus => ({
  engine: "docker",
  id: "a".repeat(12),
  name: "herdr-world-share-demo",
  shareId: "demo",
  access: "shared-account",
  network: "internet",
  image: "localhost/herdr-world-pair-box:dev",
  state: "running",
  status: "Up 1 minute",
  ...patch,
});

function supervisor() {
  const started: {
    argv: readonly string[];
    relay: ReturnType<typeof fakeRelay>;
  }[] = [];
  const said = { allowed: true };
  const egress = createEgressSupervisor({
    start: (argv) => {
      const relay = fakeRelay();
      started.push({ argv, relay });
      return relay.end;
    },
    resolve: async () => [],
    ownAddresses: () => [],
    connect: fakeInternet().connect,
    allowed: () => said.allowed,
    scheduler: fakeScheduler(),
    log: () => {},
  });
  return { egress, started, said };
}

test("a running container with internet access gets one relay, through the engine as box, with the image's node", () => {
  const { egress, started } = supervisor();
  egress.reconcile([
    container(),
    container({ id: "b".repeat(12), shareId: "quiet", network: "none" }),
    container({ id: "c".repeat(12), shareId: "resting", state: "stopped" }),
  ]);
  expect(started).toHaveLength(1);
  const [
    docker,
    exec,
    i,
    u,
    box,
    id,
    wrapper,
    node,
    inputType,
    e,
    script,
    port,
  ] = started[0]?.argv ?? [];
  expect([
    docker,
    exec,
    i,
    u,
    box,
    id,
    wrapper,
    node,
    inputType,
    e,
    port,
  ]).toEqual([
    "docker",
    "exec",
    "-i",
    "-u",
    "box",
    "a".repeat(12),
    // As box, through the image's privilege check (R3-11).
    PAIR_BOX.exec,
    "/usr/local/bin/node",
    "--input-type=module",
    "-e",
    "3128",
  ]);
  expect(script).toContain("createServer");
  // Read again: the one it has is kept, not opened twice.
  egress.reconcile([container()]);
  expect(started).toHaveLength(1);
  expect(egress.openKeys()).toEqual([`docker:${"a".repeat(12)}`]);
});

test("a container that stops, or whose share says no network now, loses its relay", async () => {
  const { egress, started, said } = supervisor();
  egress.reconcile([container()]);
  egress.reconcile([container({ state: "stopped" })]);
  expect(started[0]?.relay.stopped).toBe(true);
  egress.reconcile([container()]);
  expect(started).toHaveLength(2);
  said.allowed = false;
  egress.reconcile([container()]);
  expect(started[1]?.relay.stopped).toBe(true);
  expect(egress.openKeys()).toEqual([]);
  said.allowed = true;
  egress.reconcile([container()]);
  await egress.stop();
  expect(started[2]?.relay.stopped).toBe(true);
  // Stopped for good: nothing opens again.
  egress.reconcile([container()]);
  expect(started).toHaveLength(3);
});
