import { describe, expect, test } from "bun:test";
import { unknownHarnessReadiness } from "../../../shared/harnessReadiness";
import {
  harnessLabel,
  readinessNote,
  parseLauncherCatalog,
  retainedOutcome,
  type LaunchTarget,
} from "./agentProfiles";

describe("Agent profiles in the browser", () => {
  test("readiness says what blocks a harness and when to log in", () => {
    const catalog = {
      kinds: ["claude", "codex", "pi"],
      skills: [],
      readiness: [
        {
          kind: "claude",
          installed: true,
          logged_in: false,
          can_log_in: true,
          probe: {
            source: "world-harness-probe" as const,
            state: "ok" as const,
            reason: "complete" as const,
            observed_at: 123,
          },
        },
        {
          kind: "codex",
          installed: false,
          logged_in: null,
          can_log_in: false,
          probe: {
            source: "world-harness-probe" as const,
            state: "ok" as const,
            reason: "complete" as const,
            observed_at: 123,
          },
        },
        {
          ...unknownHarnessReadiness("pi", "auth-unsupported", 123),
          installed: true,
        },
      ],
    };
    expect(readinessNote("claude", catalog)).toEqual({
      blocked: false,
      text: "Logged out",
      login: true,
    });
    expect(readinessNote("codex", catalog)?.blocked).toBe(true);
    expect(readinessNote("pi", catalog)).toMatchObject({
      blocked: false,
      login: false,
      text: "Installed; login check not supported",
    });
    expect(readinessNote("muse", catalog)?.text).toMatch(/Not supported/);
    expect(readinessNote("claude", null)).toBeNull();
    // The one display name every view shows (shared/harnessLabels.ts).
    expect(harnessLabel("claude")).toBe("Claude Code");
    expect(harnessLabel("opencode")).toBe("OpenCode");
    expect(harnessLabel("aider")).toBe("Aider");
  });

  test("a retained outcome keeps the host its launch ran on", () => {
    const hostA: LaunchTarget = {
      connectionId: "host-a",
      generation: 2,
      workspaceId: "w1",
      workspaceLabel: "api",
    };
    const outcome = retainedOutcome(hostA, {
      status: "uncertain",
      message: "It may still be starting.",
      terminal_id: "term_7",
    });
    // The room then changes to host B; the outcome still opens A's terminal.
    expect(outcome).toEqual({
      message: "It may still be starting.",
      failed: false,
      terminal: {
        connectionId: "host-a",
        runtimeGeneration: 2,
        terminalId: "term_7",
      },
    });
    expect(retainedOutcome(hostA, { status: "failed" })).toEqual({
      message: "",
      failed: true,
      terminal: null,
    });
  });
});

test("unknown and older readiness cannot block a supported kind or offer login", () => {
  for (const readiness of [
    undefined,
    [{ kind: "codex", installed: false }],
    [{ kind: "codex", installed: "no" }],
  ]) {
    const catalog = parseLauncherCatalog({
      kinds: ["codex"],
      skills: [],
      readiness,
    });
    expect(catalog.readiness[0]?.installed).toBeNull();
    expect(readinessNote("codex", catalog)).toEqual({
      blocked: false,
      login: false,
      text: "Readiness unknown — Check again",
    });
  }
  const windows = {
    kinds: ["codex"],
    skills: [],
    readiness: [unknownHarnessReadiness("codex", "windows-unsupported", 123)],
  };
  expect(readinessNote("codex", windows)).toMatchObject({
    blocked: false,
    login: false,
    text: "Readiness is not checked on Windows",
  });
});

test("duplicate readiness and unknown auth remain distinct from sign-out", () => {
  const ready = {
    ...unknownHarnessReadiness("codex", "unreadable-status", 123),
    installed: true,
    can_log_in: true,
  };
  const catalog = parseLauncherCatalog({
    kinds: ["codex"],
    readiness: [ready],
  });
  expect(readinessNote("codex", catalog)).toEqual({
    blocked: false,
    login: false,
    text: "Login status unknown — Check again",
  });
  expect(
    parseLauncherCatalog({ kinds: ["codex"], readiness: [ready, ready] })
      .readiness[0]?.installed,
  ).toBeNull();
});
