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
  harnessTokenRows,
  isCanonicalHarness,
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
const CLAUDE = "claude";
if (!isCanonicalHarness(CLAUDE)) throw new Error("claude is a registry id");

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
  expect(harnessToken(vault, CLAUDE)).toEqual({
    token: TOKEN,
    kind: "oauth",
  });
  const get = await (await call("GET")).text();
  expect(get).not.toContain(TOKEN);

  const cleared = await call("PUT", { token: null });
  expect(await cleared.json()).toEqual({ harness: "claude", set: false });
  expect(harnessToken(vault, CLAUDE)).toBeUndefined();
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
  expect(harnessToken(vault, CLAUDE)).toEqual({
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
  expect(harnessToken(vault, CLAUDE)).toBeUndefined();
  vault.set("harness.claude.token.kind", "oauth");
  expect(readFileSync(path, "utf8")).not.toContain("other.token");
  expect(readFileSync(path, "utf8")).not.toContain("nonesuch");
  expect(harnessToken(vault, CLAUDE)).toEqual({
    token: TOKEN,
    kind: "oauth",
  });
});

test("a harness alias gets no entry of its own: the route refuses it and the vault drops it", async () => {
  const { path, vault, call } = setup();
  expect((await call("GET", undefined, "claude-code")).status).toBe(404);
  const put = await call("PUT", { token: TOKEN, kind: "oauth" }, "claude-code");
  expect(put.status).toBe(404);
  expect(harnessTokenRows(vault, ["claude-code"])).toEqual([]);
  writeFileSync(
    path,
    JSON.stringify({
      version: 2,
      secrets: { "harness.claude-code.token": TOKEN, "jira.token": "j" },
    }),
    { mode: 0o600 },
  );
  expect(vault.status().secrets.map((secret) => secret.name)).toEqual([
    "jira.token",
  ]);
});

test("a body harness cannot override the harness in the path", async () => {
  const { vault, call } = setup();
  const put = await call("PUT", {
    harness: "codex",
    token: TOKEN,
    kind: "api_key",
  });
  expect(put.status).toBe(200);
  expect(await put.json()).toEqual({
    harness: "claude",
    set: true,
    kind: "api_key",
  });
  expect(harnessToken(vault, CLAUDE)).toEqual({
    token: TOKEN,
    kind: "api_key",
  });
  expect(vault.get("harness.codex.token")).toBeUndefined();
});

test("a request body past the limit is refused by bytes before it is parsed", async () => {
  const { vault, call } = setup();
  const response = await call("PUT", {
    token: "é".repeat(MAX_HARNESS_TOKEN * 4),
    kind: "oauth",
  });
  expect(response.status).toBe(400);
  expect((await response.json()).error).toContain("too large");
  expect(harnessToken(vault, CLAUDE)).toBeUndefined();
});

test("a token the vault has no room for answers 413 and keeps every other secret", async () => {
  const { path, vault, call } = setup();
  vault.set("jira.token", "j".repeat(7_600));
  const before = readFileSync(path, "utf8");
  const response = await call("PUT", { token: "c".repeat(900), kind: "oauth" });
  expect(response.status).toBe(413);
  expect(readFileSync(path, "utf8")).toBe(before);
  expect(vault.get("jira.token")).toHaveLength(7_600);
  expect(harnessToken(vault, CLAUDE)).toBeUndefined();
});

test("an unreadable vault answers 409 and is left as it was", async () => {
  const { path, call } = setup();
  writeFileSync(path, "{not json", { mode: 0o600 });
  const response = await call("PUT", { token: TOKEN, kind: "oauth" });
  expect(response.status).toBe(409);
  expect(readFileSync(path, "utf8")).toBe("{not json");
});

test("rows list every supported harness, set or not, with only its kind", () => {
  const { vault } = setup();
  vault.update({
    "harness.claude.token": TOKEN,
    "harness.claude.token.kind": "api_key",
  });
  expect(harnessTokenRows(vault, ["claude", "codex", "nonesuch"])).toEqual([
    {
      harness: "claude",
      label: "Claude Code token for shared runs",
      set: true,
      kind: "api_key",
    },
    { harness: "codex", label: "Codex token for shared runs", set: false },
  ]);
});
