import { afterEach, expect, test } from "bun:test";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  harnessToken,
  MAX_HARNESS_TOKEN,
  normalizeHarnessToken,
} from "./harness-tokens";
import { createHarnessTokenHttpHandler } from "./http";
import { fileVault } from "./vault";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});
function setup() {
  const root = mkdtempSync(join(tmpdir(), "world-harness-token-"));
  dirs.push(root);
  const path = join(root, "source-secrets.json");
  const vault = fileVault(path);
  const handler = createHarnessTokenHttpHandler(vault);
  const call = async (method: string, body?: unknown, harness = "claude") => {
    const path = `/api/world/integrations/harness-token/${harness}`;
    const response = await handler(
      new Request(`http://world.test${path}`, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      path,
    );
    return response!;
  };
  return { path, vault, call };
}
const TOKEN = "test-token-not-real";

test("sets, reports and clears a Claude token without ever returning it", async () => {
  const { path, vault, call } = setup();
  expect(await (await call("GET")).json()).toEqual({
    harness: "claude",
    set: false,
  });
  const put = await call("PUT", { token: ` ${TOKEN} `, kind: "oauth" });
  expect(put.status).toBe(200);
  const text = await put.text();
  expect(JSON.parse(text)).toEqual({
    harness: "claude",
    set: true,
    kind: "oauth",
  });
  expect(text).not.toContain(TOKEN);
  expect(JSON.stringify(vault.status())).not.toContain(TOKEN);
  expect(vault.status().secrets).toEqual([
    {
      name: "harness.claude.token",
      label: "Claude Code token for shared runs",
      usedBy: "Shared runs",
    },
  ]);
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(harnessToken(vault, "claude")).toEqual({
    token: TOKEN,
    kind: "oauth",
  });
  const get = await (await call("GET")).text();
  expect(get).not.toContain(TOKEN);

  const cleared = await call("PUT", { token: null });
  expect(await cleared.json()).toEqual({ harness: "claude", set: false });
  expect(harnessToken(vault, "claude")).toBeUndefined();
  expect(readFileSync(path, "utf8")).not.toContain("claude");
});

test("refuses bad tokens, kinds, methods and harnesses and keeps the saved token", async () => {
  const { vault, call } = setup();
  await call("PUT", { token: TOKEN, kind: "api_key" });
  for (const body of [
    { token: TOKEN },
    { token: TOKEN, kind: "other" },
    { token: "has space", kind: "oauth" },
    { token: "bad\u0007char", kind: "oauth" },
    { token: "x".repeat(MAX_HARNESS_TOKEN + 1), kind: "oauth" },
    { token: 5, kind: "oauth" },
  ]) {
    const response = await call("PUT", body);
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain(TOKEN);
  }
  expect(harnessToken(vault, "claude")).toEqual({
    token: TOKEN,
    kind: "api_key",
  });
  expect((await call("PUT", [])).status).toBe(400);
  expect((await call("DELETE")).status).toBe(405);
  expect((await call("GET", undefined, "nothing")).status).toBe(404);
});

test("an empty token clears; a token of the longest size fits beside Jira", () => {
  expect(normalizeHarnessToken("  ")).toBeNull();
  expect(normalizeHarnessToken(undefined)).toBeNull();
  const { path, vault } = setup();
  vault.set("jira.token", "j".repeat(1_024));
  vault.set("harness.claude.token", "c".repeat(MAX_HARNESS_TOKEN));
  vault.set("harness.claude.token.kind", "oauth");
  expect(statSync(path).size).toBeLessThan((8 * 1024) / 2);
  expect(vault.get("harness.claude.token")).toHaveLength(MAX_HARNESS_TOKEN);
});

test("unknown vault names are still dropped and an unknown kind yields no token", () => {
  const { path, vault } = setup();
  writeFileSync(
    path,
    JSON.stringify({
      version: 2,
      secrets: {
        "harness.claude.token": TOKEN,
        "harness.claude.token.kind": "weird",
        "other.token": "x",
        "harness.nonesuch.token": "x",
      },
    }),
    { mode: 0o600 },
  );
  expect(harnessToken(vault, "claude")).toBeUndefined();
  vault.set("harness.claude.token.kind", "oauth");
  expect(readFileSync(path, "utf8")).not.toContain("other.token");
  expect(readFileSync(path, "utf8")).not.toContain("nonesuch");
  expect(harnessToken(vault, "claude")).toEqual({
    token: TOKEN,
    kind: "oauth",
  });
});
