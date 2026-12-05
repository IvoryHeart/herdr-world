import { expect, test } from "bun:test";
import { largest, TabFrames } from "./tab-metrics";

const sent = (id: string, method: string) => JSON.stringify({ id, method });

test("a reply is accounted to its request's method, with its round trip", () => {
  const frames = new TabFrames();
  frames.sent(sent("1", "world.desk.get"), 10);
  frames.received(JSON.stringify({ id: "1", result: { revision: 3 } }), 10.25);
  expect(frames.account.requests).toEqual({ "world.desk.get": 1 });
  expect(frames.account.roundTrips["world.desk.get"]).toEqual([250]);
  expect(frames.account.largestReply.method).toBe("world.desk.get");
  expect(frames.inFlight()).toEqual([]);
});

test("a chunked snapshot is one reply of all its chunks, and sets the revision", () => {
  const frames = new TabFrames();
  const body = JSON.stringify({ revision: 42, connections: [] });
  const halves = [body.slice(0, 10), body.slice(10)];
  frames.sent(sent("s", "world.snapshot"), 0);
  const chunks = halves.map((data, index) =>
    JSON.stringify({
      id: "s",
      world_snapshot_chunk: { index, total: 2, data },
    }),
  );
  frames.received(chunks[0]!, 0.1);
  expect(frames.inFlight()).toEqual(["world.snapshot"]);
  expect(frames.account.snapshotRevision).toBe(0);
  frames.received(chunks[1]!, 0.2);
  expect(frames.inFlight()).toEqual([]);
  expect(frames.account.snapshotRevision).toBe(42);
  expect(frames.account.largestReply).toEqual({
    method: "world.snapshot",
    chars: chunks[0]!.length + chunks[1]!.length,
  });
});

test("controls are counted by type; a phase keeps the revision a page holds", () => {
  const frames = new TabFrames();
  frames.opened();
  frames.sent(sent("s", "world.snapshot"), 0);
  frames.received(JSON.stringify({ id: "s", result: { revision: 7 } }), 0.01);
  for (let n = 0; n < 3; n += 1)
    frames.received(
      JSON.stringify({ control: { type: "world_desk_changed", revision: n } }),
      0.02,
    );
  const first = frames.phase();
  expect(first.controls).toEqual({ world_desk_changed: 3 });
  expect(first.sockets).toBe(1);
  expect(frames.account.snapshotRevision).toBe(7);
  expect(frames.account.controls).toEqual({});
  expect(frames.account.sockets).toBe(0);
});

test("listeners hear every frame and close until removed", () => {
  const frames = new TabFrames();
  let heard = 0;
  const stop = frames.onChange(() => (heard += 1));
  frames.received("not json", 0);
  frames.closed();
  stop();
  frames.received("{}", 0);
  expect(heard).toBe(2);
  expect(frames.account.closes).toBe(1);
  expect(largest([])).toBe(0);
  expect(largest([3, 9, 4])).toBe(9);
});
