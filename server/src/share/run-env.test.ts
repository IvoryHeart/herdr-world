import { expect, test } from "bun:test";
import type { SharedRunToken } from "./harness/types";
import {
  type SharedRunLaunch,
  SharedRunRefused,
  sharedRunPlan,
} from "./run-env";

const OAUTH: SharedRunToken = { kind: "oauth", value: "test-token-not-real" };
const KEY: SharedRunToken = { kind: "api_key", value: "test-key-not-real" };

const ports = (tokens: Record<string, SharedRunToken>) => {
  const asked: string[] = [];
  return {
    asked,
    token(harness: string) {
      asked.push(harness);
      return tokens[harness];
    },
  };
};

/** A headless launch in a shared container, unless `patch` says otherwise. */
const launch = (patch: Partial<SharedRunLaunch> = {}): SharedRunLaunch => ({
  sharedHost: true,
  kind: "claude",
  profile: false,
  resume: false,
  prompt: "Fix the failing test",
  ...patch,
});

test("a host that isn't a shared container, or a plain shell, gets no token", () => {
  const tokens = ports({ claude: OAUTH });
  expect(sharedRunPlan(launch({ sharedHost: false }), tokens)).toBeUndefined();
  expect(sharedRunPlan(launch({ kind: null }), tokens)).toBeUndefined();
  // Not a shared container: a profile or resume is not this rule's business.
  expect(
    sharedRunPlan(launch({ sharedHost: false, profile: true }), tokens),
  ).toBeUndefined();
  expect(tokens.asked).toEqual([]);
});

test("a run in a shared container gets this World's token in the adapter's variable", () => {
  expect(sharedRunPlan(launch(), ports({ claude: OAUTH }))?.secretEnv).toEqual({
    CLAUDE_CODE_OAUTH_TOKEN: "test-token-not-real",
  });
  expect(sharedRunPlan(launch(), ports({ claude: KEY }))?.secretEnv).toEqual({
    ANTHROPIC_API_KEY: "test-key-not-real",
  });
});

test("the token is never in the program, only in the secret environment", () => {
  const plan = sharedRunPlan(launch(), ports({ claude: OAUTH }))!;
  expect(JSON.stringify(plan.program)).not.toContain("test-token-not-real");
});

test("an alias is read as the harness's own id", () => {
  const tokens = ports({ claude: OAUTH });
  sharedRunPlan(launch({ kind: "claude-code" }), tokens);
  expect(tokens.asked).toEqual(["claude"]);
});

test("without this World's token the run is refused, never started with another login", () => {
  expect(() => sharedRunPlan(launch(), ports({}))).toThrow(SharedRunRefused);
  expect(() => sharedRunPlan(launch(), ports({}))).toThrow(
    "Set your Claude Code token in Integrations → Vault first.",
  );
});

test("a harness without a shared-run adapter is refused with its reason", () => {
  const tokens = ports({ codex: OAUTH });
  expect(() => sharedRunPlan(launch({ kind: "codex" }), tokens)).toThrow(
    /can't run in a shared container yet: World knows its one-task command/,
  );
  expect(tokens.asked).toEqual([]);
});

test("an interactive launch would carry the token, so a profile, a resume or no prompt is refused before the token is read", () => {
  const cases: [Partial<SharedRunLaunch>, string][] = [
    [{ profile: true }, "agent profiles aren't used there yet"],
    [{ resume: true }, "an agent can't be resumed there"],
    [{ prompt: "" }, "A run in a shared container needs a prompt"],
    [{ prompt: "  \n " }, "A run in a shared container needs a prompt"],
  ];
  for (const [patch, message] of cases) {
    const tokens = ports({ claude: OAUTH });
    expect(() => sharedRunPlan(launch(patch), tokens)).toThrow(
      SharedRunRefused,
    );
    expect(() => sharedRunPlan(launch(patch), tokens)).toThrow(message);
    expect(tokens.asked).toEqual([]);
  }
});
