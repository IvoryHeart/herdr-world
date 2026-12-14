import { describe, expect, test } from "bun:test";
import { isCoreEnvName } from "../../herdr-core/run-params";
import { claudeSharedRun as h } from "./claude";

const line = (o: unknown) => JSON.stringify(o);

describe("claude shared-run adapter", () => {
  test("the prompt travels on stdin, never in argv", () => {
    for (const prompt of [
      "fix it; rm -rf / && echo 'x'",
      "-p",
      "--",
      "--dangerously-skip-permissions",
      "fix --dangerously-skip-permissions now",
    ]) {
      const cmd = h.headlessArgv(prompt, {
        model: "m1",
        resumeSessionId: "s1",
        maxTurns: 5,
      });
      expect(cmd.stdin).toBe(prompt);
      expect(cmd.argv).toEqual([
        "claude",
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--model",
        "m1",
        "--resume",
        "s1",
        "--max-turns",
        "5",
      ]);
    }
    expect(h.headlessArgv("p").argv).toHaveLength(5);
  });

  test("refuses option values that could be read as options", () => {
    for (const bad of [
      "",
      "-x",
      "--dangerously-skip-permissions",
      "a b",
      "a\nb",
      "x".repeat(129),
    ]) {
      expect(() => h.headlessArgv("p", { model: bad })).toThrow(
        "The model is not valid.",
      );
      expect(() => h.headlessArgv("p", { resumeSessionId: bad })).toThrow(
        "The session id is not valid.",
      );
    }
    expect(h.headlessArgv("p", { model: "claude-x:1.5_a" }).argv).toContain(
      "claude-x:1.5_a",
    );
    for (const turns of [0, -1, 1.5, Number.NaN, 1001])
      expect(() => h.headlessArgv("p", { maxTurns: turns })).toThrow(
        "The turn limit is not valid.",
      );
  });

  test("a run's variables name the relay and a placeholder, never a credential", () => {
    const at = { address: "http://127.0.0.1:8080", placeholder: "world-run-1" };
    const common = {
      ANTHROPIC_BASE_URL: at.address,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    };
    expect(h.runEnv({ ...at, kind: "oauth" })).toEqual({
      ...common,
      CLAUDE_CODE_OAUTH_TOKEN: at.placeholder,
    });
    expect(h.runEnv({ ...at, kind: "api_key" })).toEqual({
      ...common,
      ANTHROPIC_API_KEY: at.placeholder,
    });
    expect(isCoreEnvName("HC_X")).toBe(false);
    expect(isCoreEnvName("1A")).toBe(false);
  });

  test("reads progress", () => {
    expect(
      h.readOutputLine(
        line({
          type: "assistant",
          message: { content: [{ type: "text", text: "Looking  at\nfiles" }] },
        }),
      ),
    ).toEqual({ type: "progress", kind: "text", summary: "Looking at files" });
    expect(
      h.readOutputLine(
        line({
          type: "assistant",
          message: { content: [{ type: "tool_use", name: "Edit", input: {} }] },
        }),
      ),
    ).toEqual({ type: "progress", kind: "tool", summary: "Using Edit" });
  });

  test("reads finished, failed and quota results", () => {
    expect(
      h.readOutputLine(
        line({
          type: "result",
          subtype: "success",
          is_error: false,
          session_id: "s1",
          total_cost_usd: 0.5,
          usage: { input_tokens: 3, output_tokens: 4 },
          result: "Done",
        }),
      ),
    ).toEqual({
      type: "finished",
      sessionId: "s1",
      costUsd: 0.5,
      usage: { inputTokens: 3, outputTokens: 4 },
      result: "Done",
    });
    expect(
      h.readOutputLine(
        line({ type: "result", is_error: true, result: "Boom" }),
      ),
    ).toEqual({ type: "failed", reason: "Boom", sessionId: undefined });
    const q = h.readOutputLine(
      line({
        type: "result",
        is_error: true,
        result: "Claude AI usage limit reached|1700000000",
      }),
    );
    expect(q).toEqual({
      type: "quota_exhausted",
      reason: "Claude AI usage limit reached",
      resetsAt: 1700000000,
    });
    expect(h.isQuotaExhausted(q)).toBe(true);
    const r = h.readOutputLine(
      line({
        type: "rate_limit_event",
        rate_limit_info: { status: "rejected", resetsAt: 1700000500 },
      }),
    );
    expect(r).toMatchObject({ type: "quota_exhausted", resetsAt: 1700000500 });
    expect(h.isQuotaExhausted({ type: "ignored" })).toBe(false);
  });

  test("unknown or malformed lines are ignored and never throw", () => {
    for (const bad of [
      "",
      "not json",
      "[]",
      "null",
      "42",
      line({ type: "system" }),
      line({ type: "assistant", message: 7 }),
      line({ type: "result" }),
      line({ type: "result", subtype: "success", result: "Done" }),
      line({ type: "assistant", message: { content: [null, 3, "x"] } }),
      line({ type: "rate_limit_event", rate_limit_info: "no" }),
      "x".repeat(1_000_001),
    ])
      expect(h.readOutputLine(bad)).toEqual({ type: "ignored" });
  });

  test("a long summary is clipped", () => {
    const event = h.readOutputLine(
      line({
        type: "assistant",
        message: { content: [{ type: "text", text: "word ".repeat(500) }] },
      }),
    );
    expect(event.type === "progress" && event.summary.length).toBe(200);
  });

  test("its model calls go to one https origin and a short fixed list", () => {
    expect(new URL(h.model.origin).origin).toBe(h.model.origin);
    expect(new URL(h.model.origin).protocol).toBe("https:");
    for (const { method, target } of h.model.calls) {
      expect(method).toBe("POST");
      expect(target).toStartWith("/v1/messages");
    }
    const listed = h.model.requestHeaders;
    for (const name of ["authorization", "x-api-key", "cookie", "host"])
      expect(listed).not.toContain(name);
  });

  test("handover prompt is deterministic", () => {
    const input = {
      task: "Add tests",
      summary: "Wrote half",
      gitState: "M a.ts",
    };
    const a = h.handoverPrompt(input);
    expect(a).toBe(h.handoverPrompt(input));
    expect(a).toContain("Add tests");
    expect(a).toContain("Wrote half");
    expect(a).toContain("M a.ts");
  });
});
