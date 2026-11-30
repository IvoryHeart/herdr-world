import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { Watch } from "@earendil-works/chord/watch";
import { expect, test } from "bun:test";
import { observePiView } from "./pi-observation";

test("Pi watch values and final projections stay serialized across an awaited read", async () => {
  const watch = new Watch(
    0,
    () => {},
    () => {},
  );
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const drawn: string[] = [];
  try {
    const render = await observePiView(watch, async (value) => {
      drawn.push(`start ${value}`);
      if (value === 1) {
        entered.resolve();
        await release.promise;
      }
      drawn.push(`end ${value}`);
    });
    watch.advance(
      { kind: "value", value: 1, ops: [["r", 1]], retired: false },
      BACKGROUND_CONTEXT,
    );
    await entered.promise;
    const final = render(2);
    expect(drawn).toEqual(["start 0", "end 0", "start 1"]);
    release.resolve();
    await final;
    expect(drawn).toEqual([
      "start 0",
      "end 0",
      "start 1",
      "end 1",
      "start 2",
      "end 2",
    ]);
  } finally {
    release.resolve();
    await watch.stop();
  }
});

test("a failed Pi watch call ends observation without drawing a stale value", async () => {
  const failure = new Error("Synthetic observation failure");
  const errors: unknown[] = [];
  const watch = new Watch(
    0,
    () => {},
    (error) => errors.push(error),
  );
  const drawn: number[] = [];
  await observePiView(watch, async (value) => {
    drawn.push(value);
  });
  watch.fail(failure, BACKGROUND_CONTEXT);
  expect(await watch.closed).toEqual({
    kind: "listener_error",
    error: failure,
  });
  expect(errors).toEqual([failure]);
  expect(drawn).toEqual([0]);
});
