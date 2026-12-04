import { expect, test } from "bun:test";
import { currentReviewStop, markShownReport } from "./shownReport";
import type { WorldFinished } from "./worldFinished";
import type { WorldLeafObject } from "./worldObject";

const leaf = { id: "local:agent:w1:p1" } as unknown as WorldLeafObject;

test("Town's Mark reviewed toasts success only once the service saved the mark", async () => {
  const toasts: [string, string][] = [];
  const toast = (kind: "ok" | "error", text: string) =>
    toasts.push([kind, text]);
  const marked: string[] = [];
  // Saved: the stop shown is the one marked.
  expect(
    await markShownReport(
      async (_, stop) => (marked.push(stop), true),
      leaf,
      "stop:shown",
      "builder",
      toast,
    ),
  ).toBe(true);
  // Refused (an unavailable store or a rejected Desk write), or thrown.
  expect(
    await markShownReport(
      async () => false,
      leaf,
      "stop:shown",
      "builder",
      toast,
    ),
  ).toBe(false);
  expect(
    await markShownReport(
      async () => {
        throw new Error("offline");
      },
      leaf,
      "stop:shown",
      "builder",
      toast,
    ),
  ).toBe(false);
  expect(marked).toEqual(["stop:shown"]);
  expect(toasts.map(([kind]) => kind)).toEqual(["ok", "error", "error"]);
  expect(toasts[1]![1]).toContain("Could not save the review mark for builder");
});

test("a finish World published with its own review is the current stop, so a newer finish is a new report", () => {
  const core = {
    connectionId: "core-alpha",
    connectionGeneration: 1,
    terminalId: "terminal-a",
    pane: { pane_id: "w1:p1" },
  } as unknown as WorldLeafObject;
  const finished = (stop: string) =>
    ({
      entries: [
        {
          pane: { connectionId: "core-alpha", paneId: "w1:p1" },
          review: { identity: {}, stop },
        },
      ],
    }) as unknown as WorldFinished;
  const unverified = { verified: false, records: [] };
  expect(currentReviewStop(core, finished("seen:[20,null]"), unverified)).toBe(
    "seen:[20,null]",
  );
  expect(currentReviewStop(core, finished("seen:[40,null]"), unverified)).toBe(
    "seen:[40,null]",
  );
  // Without one, Desk's record names it, and none while it is unverified.
  expect(currentReviewStop(core, { entries: [] }, unverified)).toBeNull();
});
