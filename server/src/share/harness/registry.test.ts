import { describe, expect, test } from "bun:test";
import { HARNESS_REGISTRY } from "../../../../shared/harnessRegistry";
import { HEADLESS_HARNESSES } from "../../herdr-core/harness";
import { listSharedRunHarnesses } from "./registry";

/** Each harness's class, in full: a change here is a decision to review. */
const CLASSES = {
  supported: ["claude"],
  planned: [
    "codex",
    "pi",
    "copilot",
    "droid",
    "opencode",
    "qwen",
    "cursor",
    "gemini",
  ],
  not_supported: [
    "omp",
    "devin",
    "kimi",
    "kilo",
    "hermes",
    "qodercli",
    "letta",
    "mastracode",
    "antigravity-cli",
    "grok",
    "kiro",
    "muse",
    "amp",
    "crush",
  ],
} as const;

describe("shared-run harness registry", () => {
  test("classifies every registry harness and every one with a one-task command, once", () => {
    const ids = listSharedRunHarnesses().map((entry) => entry.id);
    expect(new Set(ids)).toEqual(
      new Set([
        ...HARNESS_REGISTRY.map((entry) => entry.id),
        ...HEADLESS_HARNESSES,
      ]),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("each harness is in its reviewed class", () => {
    for (const state of ["supported", "planned", "not_supported"] as const)
      expect(
        listSharedRunHarnesses()
          .filter((entry) => entry.support.state === state)
          .map((entry) => entry.id)
          .sort(),
      ).toEqual([...CLASSES[state]].sort());
  });

  test("only a supported harness carries an adapter; every other says why not", () => {
    for (const { support, adapter } of listSharedRunHarnesses())
      if (support.state === "supported") expect(adapter).toBeDefined();
      else {
        expect(adapter).toBeUndefined();
        expect(support.reason).toMatch(/\.$/);
      }
  });

  test("a harness World can't start is told apart from one with no one-task command", () => {
    const reason = (id: string) =>
      listSharedRunHarnesses().find((entry) => entry.id === id)?.support.reason;
    expect(reason("amp")).toContain("only recognizes it");
    expect(reason("kimi")).toContain("no command");
    expect(reason("codex")).toContain("hasn't checked");
  });
});
