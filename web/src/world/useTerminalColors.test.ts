import { expect, test } from "bun:test";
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
