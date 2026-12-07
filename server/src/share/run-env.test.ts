import { expect, test } from "bun:test";
import type { SharedRunToken } from "./harness/types";
import { SharedRunRefused, sharedRunSecretEnv } from "./run-env";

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

test("a host that isn't a shared container, or a plain shell, gets no token", () => {
  const tokens = ports({ claude: OAUTH });
  expect(
    sharedRunSecretEnv({ sharedHost: false, kind: "claude" }, tokens),
  ).toBeUndefined();
  expect(
    sharedRunSecretEnv({ sharedHost: true, kind: null }, tokens),
  ).toBeUndefined();
  expect(tokens.asked).toEqual([]);
});

test("a run in a shared container gets this World's token in the adapter's variable", () => {
  expect(
    sharedRunSecretEnv(
      { sharedHost: true, kind: "claude" },
      ports({ claude: OAUTH }),
    ),
  ).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: "test-token-not-real" });
  expect(
    sharedRunSecretEnv(
      { sharedHost: true, kind: "claude" },
      ports({ claude: KEY }),
    ),
  ).toEqual({ ANTHROPIC_API_KEY: "test-key-not-real" });
});

test("an alias is read as the harness's own id", () => {
  const tokens = ports({ claude: OAUTH });
  sharedRunSecretEnv({ sharedHost: true, kind: "claude-code" }, tokens);
  expect(tokens.asked).toEqual(["claude"]);
});

test("without this World's token the run is refused, never started with another login", () => {
  expect(() =>
    sharedRunSecretEnv({ sharedHost: true, kind: "claude" }, ports({})),
  ).toThrow(SharedRunRefused);
  expect(() =>
    sharedRunSecretEnv({ sharedHost: true, kind: "claude" }, ports({})),
  ).toThrow("Set your Claude Code token in Integrations → Vault first.");
});

test("a harness without a shared-run adapter is refused with its reason", () => {
  const tokens = ports({ codex: OAUTH });
  expect(() =>
    sharedRunSecretEnv({ sharedHost: true, kind: "codex" }, tokens),
  ).toThrow(/can't run in a shared container yet: No shared-run adapter yet\./);
  expect(tokens.asked).toEqual([]);
});
