import { describe, expect, test } from "bun:test";
import { HARNESS_REGISTRY } from "../../../../shared/harnessRegistry";
import { listSharedRunHarnesses } from "./registry";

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

  test("only a supported harness carries its adapter", () => {
    const list = listSharedRunHarnesses();
    expect(list.find((l) => l.id === "claude")?.adapter?.id).toBe("claude");
    expect(list.find((l) => l.id === "codex")?.adapter).toBeUndefined();
  });
});
