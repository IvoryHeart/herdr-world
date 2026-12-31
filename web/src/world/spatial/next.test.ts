import { afterEach, expect, test } from "bun:test";
import { EMPTY_BIN, type BinEntry } from "../../../../shared/bin";
import { publishedNeedsYou } from "../testing/needsYouFixture";
import { publishNeedsYouForFixture } from "../useWorldNeedsYou";
import type { WorldAsk } from "../worldAsks";
import type { WorldLeafObject, WorldObject } from "../worldObject";
import { spatialNextOrder, spatialQueues } from "./next";

const leaf = (id: string, status: string, own: object = {}) =>
  ({
    id,
    kind: "agent",
    nativeId: `w1:${id}`,
    connectionId: "local",
    generation: 1,
    label: id,
    agentName: id,
    name: id,
    hostLabel: "Example host",
    spaceLabel: "example",
    tabLabel: id,
    status,
    stale: false,
    actionable: true,
    lastActivityAt: 1,
    terminalId: `terminal-${id}`,
    pane: { pane_id: `w1:${id}` },
    stateLabels: {},
    ...own,
  }) as unknown as WorldLeafObject;

const NO_BIN = { ...EMPTY_BIN, readAt: 0, verified: true };

afterEach(() => publishNeedsYouForFixture(null));

/** Asked from a terminal World doesn't show: it still waits for you. */
const question = {
  id: "question",
  at: 1,
  actor: { label: "someone", verified: false },
  question: "Ship now?",
  options: ["Ship"],
  owner_only: true,
} as unknown as WorldAsk;

test("each find key steps through its own list, and its count is the list's length", () => {
  const leaves = [
    leaf("asks", "blocked"),
    leaf("finished", "done"),
    leaf("resting", "idle"),
    leaf("building", "working"),
    leaf("gone", "working", { stale: true }),
  ];
  const world = {
    leaves,
    nodeById: new Map(leaves.map((entry) => [entry.id, entry])),
  } as unknown as WorldObject;
  publishNeedsYouForFixture(
    publishedNeedsYou({ asks: [["question", 1]], blocked: [leaves[0]!] }),
  );
  const queues = spatialQueues(world, [question], NO_BIN);
  const ids = (name: keyof typeof queues) =>
    queues[name].map(({ leafId }) => leafId);
  expect(ids("needs")).toEqual([null, "asks"]);
  expect(ids("finished")).toEqual(["finished"]);
  expect(ids("quiet")).toEqual(["resting"]);
  // An offline host's last known state is nothing to step to.
  expect(ids("busy")).toEqual(["building"]);
  // Together, N and , are Needs you's own list: nothing is lost between them.
  expect(queues.needs.length + queues.finished.length).toBe(
    spatialNextOrder(world, [question]).length,
  );
});

test("agents in the bin are no stop for B and full stop, but what they wait for stays", () => {
  const leaves = [
    leaf("building", "working"),
    leaf("waiting", "working"),
    leaf("riding", "working"),
    leaf("closing", "working"),
    leaf("resting", "idle"),
    leaf("dropped", "idle"),
    leaf("asks", "blocked"),
    leaf("finished", "done"),
  ];
  const world = {
    leaves,
    nodeById: new Map(leaves.map((entry) => [entry.id, entry])),
  } as unknown as WorldObject;
  publishNeedsYouForFixture(publishedNeedsYou({ blocked: [leaves[6]!] }));
  const entry = (id: string, own: object = {}) =>
    ({
      id: `bin-${id}`,
      connection_id: "local",
      connection_generation: 1,
      pane_id: `w1:${id}`,
      terminal_id: `terminal-${id}`,
      riding: false,
      ...own,
    }) as unknown as BinEntry;
  const ids = (bin: Parameters<typeof spatialQueues>[2]) => {
    const { needs, finished, quiet, busy } = spatialQueues(world, [], bin);
    return [needs, finished, quiet, busy].map((queue) =>
      queue.map(({ leafId }) => leafId),
    );
  };
  expect(
    ids({
      ...NO_BIN,
      entries: [
        entry("waiting"),
        entry("riding", { riding: true }),
        entry("dropped"),
        entry("asks"),
        entry("finished"),
        // Its terminal on an earlier run of the host is another agent.
        entry("building", { connection_generation: 0 }),
      ],
      closing: [entry("closing")],
    }),
  ).toEqual([["asks"], ["finished"], ["resting"], ["building"]]);
  // Put back, each is a stop again.
  expect(ids(NO_BIN).slice(2)).toEqual([
    ["resting", "dropped"],
    ["building", "waiting", "riding", "closing"],
  ]);
});
