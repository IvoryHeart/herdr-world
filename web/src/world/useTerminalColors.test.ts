import { expect, test } from "bun:test";
import "./scale/previewFixture";
import { TownScaleRuntime } from "./scale/sceneRuntime";
import { WorldRuntimeStore } from "./runtimeStore";
import { resolveTerminalByKeys } from "./terminalColor";

// Synthetic host, room and tabs only.
const publication = (
  revision: number,
  colours: Record<string, string>,
  look: string | null = null,
) => ({
  revision,
  observed_at: revision,
  connections: [],
  appearance: {
    colours,
    terminals: {
      "host-a\u0000t1": { colour: "red", look, profile_id: look },
    },
  },
});

test("views read World's published colours; one that changes no colour keeps their object", async () => {
  const replies = [
    publication(1, { "host-a:w1:t1": "red", "~host-a:w1:t2": "red" }),
    publication(2, { "host-a:w1:t1": "red", "~host-a:w1:t2": "red" }, "p"),
    publication(3, { "host-a:w1:t1": "blue", "~host-a:w1:t2": "blue" }),
  ];
  const runtime = new WorldRuntimeStore({
    call: async () => replies.shift(),
    onControl: () => () => undefined,
    onStatus: () => () => undefined,
  });
  await runtime.refresh();
  const first = runtime.get().appearance!.colours;
  // A spawned tab shows the colour World resolved for it, not one the
  // browser derives.
  expect(resolveTerminalByKeys(first, "host-a:w1:t2", "host-a:w1").color).toBe(
    "red",
  );
  await runtime.refresh();
  // Only a look changed: the colours keep their object, so the views that
  // colour terminals do not render again.
  expect(runtime.get().appearance!.colours).toBe(first);
  expect(
    runtime.get().appearance!.terminals["host-a\u0000t1"]!.profile_id,
  ).toBe("p");
  await runtime.refresh();
  expect(runtime.get().appearance!.colours).toEqual({
    "host-a:w1:t1": "blue",
    "~host-a:w1:t2": "blue",
  });
});

test("a synthetic scene publishes its machines, groups, colours and Needs you through World's one replica", async () => {
  const runtime = new WorldRuntimeStore({
    call: async () => publication(1, { "host-a:w1:t1": "red" }),
    onControl: () => () => undefined,
    onStatus: () => () => undefined,
  });
  await runtime.refresh();
  const world = runtime.get();
  const scene = new TownScaleRuntime(() => 5_000, 1, "world-preview");
  runtime.scene.from(() => scene);
  const shown = runtime.get();
  // The scene's machines and grouping stand in for World's.
  expect(shown.hosts).toEqual(scene.hostRecords as Record<string, unknown>[]);
  expect(shown.hostGrouping).toBe(scene.hostGrouping);
  // Its rooms keep their colours beside World's, and World's still show.
  expect(shown.appearance!.colours).toEqual({
    ...scene.colours,
    "host-a:w1:t1": "red",
  });
  // The same object while nothing changes, so no view renders again.
  expect(runtime.get()).toBe(shown);
  // Answering a question changes the scene's Needs you: the replica's
  // readers hear it, and see the new set.
  let heard = 0;
  const stop = runtime.subscribe(() => heard++);
  const asks = (set: typeof shown.needsYou) =>
    set!.entries.filter((entry) => entry.kind === "ask").length;
  const asked = asks(shown.needsYou);
  expect(asked).toBe(2);
  const ask = scene
    .publication()
    .needsYou!.entries.find((entry) => entry.kind === "ask")!;
  await scene.asksClient!.call("world.ask.answer", {
    id: (ask as { askId: string }).askId,
    answer: "Only near expiry",
  });
  expect(heard).toBeGreaterThan(0);
  expect(asks(runtime.get().needsYou)).toBe(asked - 1);
  stop();
  // An ordinary page shows World's own publication, unchanged.
  runtime.scene.from(() => null);
  expect(runtime.get()).toBe(world);
});
