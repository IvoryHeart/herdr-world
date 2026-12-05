import { describe, expect, test } from "bun:test";
import { unknownHarnessReadiness } from "../../../shared/harnessReadiness";
import { bridge } from "../api";
import {
  diplomaDegree,
  harnessLabel,
  launchAgent,
  readinessNote,
  parseLauncherCatalog,
  retainedOutcome,
  setStartNoteSink,
  type LaunchTarget,
} from "./agentProfiles";

describe("Agent profiles in the browser", () => {
  test("a diploma's rank comes from its model or effort; unmapped harnesses have none", () => {
    const of = (harness: string, model = "", effort = "", name = "Reviewer") =>
      diplomaDegree({ name, harness, model, effort });
    expect(of("codex", "", "high")).toEqual({
      rank: "Doctor",
      field: "Review",
    });
    expect(of("codex", "", "medium").rank).toBe("Master");
    expect(of("claude", "haiku").rank).toBe("Bachelor");
    expect(of("claude", "opus", "", "Builder")).toEqual({
      rank: "Doctor",
      field: "Build",
    });
    // A model World doesn't rank, or the harness's default: no rank.
    expect(of("claude", "claude-custom").rank).toBeNull();
    expect(of("claude").rank).toBeNull();
    // A harness without a mapping never has a rank, whatever it names.
    expect(of("pi", "opus").rank).toBeNull();
    // A short stem keeps the whole name.
    expect(of("pi", "", "", "Scout").field).toBe("Scout");
    expect(of("pi", "", "", "Writer").field).toBe("Writer");
  });

  test("readiness says what blocks a harness and when to log in", () => {
    const catalog = {
      kinds: ["claude", "codex", "pi"],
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

test("a start's note (what it left out, and why) is shown from every view", async () => {
  const shown: string[] = [];
  const call = bridge.call;
  const note =
    "Scout started on box.example without its skills (gamma): World could not read this host's harness files.";
  const replies: Record<string, unknown>[] = [
    { status: "started", terminal_id: "t1", note },
    { status: "started", terminal_id: "t2" },
  ];
  bridge.call = (async () => replies.shift()) as typeof bridge.call;
  setStartNoteSink((text) => shown.push(text));
  try {
    const target = {
      connectionId: "alpha",
      generation: 1,
      workspaceId: "w1",
    } as LaunchTarget;
    await launchAgent(target, { profileId: "scout", label: "Scout", text: "" });
    await launchAgent(target, { kind: "pi", label: "Pi", text: "" });
  } finally {
    bridge.call = call;
    setStartNoteSink(null);
  }
  expect(shown).toEqual([note]);
});
