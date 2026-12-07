import { describe, expect, test } from "bun:test";
import { HARNESS_REGISTRY } from "../../../../shared/harnessRegistry";
import { listSharedRunHarnesses, sharedRunAdapter } from "./registry";

describe("shared-run harness registry", () => {
  test("lists every registry harness, Claude supported, the rest planned", () => {
    const list = listSharedRunHarnesses();
    expect(list.map((l) => l.id)).toEqual(HARNESS_REGISTRY.map((e) => e.id));
    for (const l of list) {
      if (l.id === "claude") expect(l.support.state).toBe("supported");
      else
        expect(l.support).toEqual({
          state: "planned",
          reason: "No shared-run adapter yet.",
        });
    }
  });

  test("only supported harnesses have a usable adapter", () => {
    expect(sharedRunAdapter("claude")?.id).toBe("claude");
    expect(sharedRunAdapter("codex")).toBeUndefined();
  });
});
