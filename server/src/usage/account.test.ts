import { afterAll, expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  readAccountLimits,
  type AccountPorts,
  type AccountResponse,
  type UsageAccountHarness,
} from "./account";
import { validateHostUsage } from "./validation";
import { usageHostProgram } from "./host";

/**
 * Synthetic markers: none of these may appear in anything World keeps or
 * sends on, only in the one request's headers to the harness's endpoint.
 */
const MARK = {
  token: "MARK_TOKEN_7f3a",
  refresh: "MARK_REFRESH_19bc",
  account: "MARK_ACCOUNT_ID_55d1",
  email: "mark-email@example.invalid",
  plan: "MARK_PLAN_pro_max",
  body: "MARK_RAW_BODY_e0e0",
};
const now = Date.parse("2026-12-04T12:00:00Z");
const roots: string[] = [];
afterAll(async () => {
  await Promise.all(
    roots.map((root) => fs.rm(root, { recursive: true, force: true })),
  );
});
async function folder() {
  const root = await fs.mkdtemp(join(tmpdir(), "account-limits-"));
  roots.push(root);
  return root;
}

const claudeLogin = (expiresAt = now + 3_600_000) => ({
  claudeAiOauth: {
    accessToken: MARK.token,
    refreshToken: MARK.refresh,
    expiresAt,
    subscriptionType: MARK.plan,
    scopes: ["user:inference"],
  },
});
const codexLogin = (access: string | null = MARK.token) => ({
  OPENAI_API_KEY: null,
  tokens: {
    id_token: `${MARK.email}.${MARK.plan}`,
    access_token: access,
    refresh_token: MARK.refresh,
    account_id: MARK.account,
  },
  last_refresh: "2026-12-04T11:00:00Z",
});
const claudeBody = {
  five_hour: { utilization: 42, resets_at: "2026-12-04T14:00:00Z" },
  seven_day: { utilization: 63.5, resets_at: "2026-12-08T09:00:00Z" },
  seven_day_opus: { utilization: 1, resets_at: null },
  account: { email: MARK.email, plan: MARK.plan, note: MARK.body },
};
const codexBody = {
  plan_type: MARK.plan,
  email: MARK.email,
  account_id: MARK.account,
  rate_limit: {
    allowed: true,
    limit_reached: false,
    primary_window: {
      used_percent: 17,
      limit_window_seconds: 18_000,
      reset_after_seconds: 3600,
      reset_at: now / 1000 + 3600,
    },
    secondary_window: {
      used_percent: 81,
      limit_window_seconds: 604_800,
      reset_after_seconds: 86_400,
    },
  },
  credits: { balance: MARK.body },
};

/** A valid host projection with no rows, to carry account readings. */
const projection = () => ({
  rows: [],
  sources: ["claude", "codex", "pi", "gemini"].map((harness) => ({
    harness,
    state: "missing",
  })),
  bindings: [],
  unsupported: [],
  truncated: false,
});

type Call = { url: string; headers: Record<string, string> };
function respond(status: number, body: unknown): AccountResponse {
  const bytes = new TextEncoder().encode(
    typeof body === "string" ? body : JSON.stringify(body),
  );
  let sent = false;
  return {
    status,
    body: {
      getReader: () => ({
        read: async () =>
          sent
            ? { done: true }
            : ((sent = true), { done: false, value: bytes }),
        cancel: async () => {},
      }),
    },
  };
}
function ports(
  answer: (call: Call) => AccountResponse | Promise<AccountResponse>,
  overrides: Partial<AccountPorts> = {},
) {
  const calls: Call[] = [];
  const value: AccountPorts = {
    fs,
    env: {},
    join,
    platform: "linux",
    fetch: async (url, init) => {
      // Copy the headers as sent: the reader clears its own copy after.
      const call = { url, headers: { ...init.headers } };
      calls.push(call);
      expect(init.redirect).toBe("error");
      expect(init.method).toBe("GET");
      return answer(call);
    },
    deadline: () => new AbortController().signal,
    ...overrides,
  };
  return { ports: value, calls };
}
async function login(name: string, content: unknown) {
  const root = await folder();
  await fs.writeFile(join(root, name), JSON.stringify(content));
  return root;
}
const read = (
  harness: UsageAccountHarness,
  root: string,
  p: AccountPorts,
  at = now,
) => readAccountLimits(harness, root, p, at);

test("Claude's limits are read through its own login with the request Claude Code makes", async () => {
  const root = await login(".credentials.json", claudeLogin());
  const { ports: p, calls } = ports(() => respond(200, claudeBody));
  const result = await read("claude", root, p);
  expect(result).toEqual({
    harness: "claude",
    state: "read",
    limit: {
      at: now,
      source: "claude-account",
      windows: [
        {
          window_minutes: 300,
          used_percent: 42,
          resets_at: Date.parse("2026-12-04T14:00:00Z"),
        },
        {
          window_minutes: 10080,
          used_percent: 63.5,
          resets_at: Date.parse("2026-12-08T09:00:00Z"),
        },
      ],
    },
  });
  expect(calls).toEqual([
    {
      url: "https://api.anthropic.com/api/oauth/usage",
      headers: {
        Authorization: `Bearer ${MARK.token}`,
        "anthropic-beta": "oauth-2025-04-20",
        Accept: "application/json",
      },
    },
  ]);
  // The login file is never written or refreshed.
  expect(
    JSON.parse(await fs.readFile(join(root, ".credentials.json"), "utf8")),
  ).toEqual(claudeLogin());
});

test("Codex's limits are read through its own login with the request Codex makes", async () => {
  const root = await login("auth.json", codexLogin());
  const { ports: p, calls } = ports(() => respond(200, codexBody));
  const result = await read("codex", root, p);
  expect(result).toEqual({
    harness: "codex",
    state: "read",
    limit: {
      at: now,
      source: "codex-account",
      windows: [
        { window_minutes: 300, used_percent: 17, resets_at: now + 3_600_000 },
        {
          window_minutes: 10080,
          used_percent: 81,
          resets_at: now + 86_400_000,
        },
      ],
    },
  });
  expect(calls).toEqual([
    {
      url: "https://chatgpt.com/backend-api/wham/usage",
      headers: {
        Authorization: `Bearer ${MARK.token}`,
        Accept: "application/json",
        "ChatGPT-Account-Id": MARK.account,
      },
    },
  ]);
  expect(
    JSON.parse(await fs.readFile(join(root, "auth.json"), "utf8")),
  ).toEqual(codexLogin());
});

test("a missing, expired or refused login reads as a sign-in, never as a level", async () => {
  const never = () => {
    throw new Error("no request expected");
  };
  // A harness folder without a login: signed out, no request.
  const empty = await folder();
  for (const harness of ["claude", "codex"] as const)
    expect(await read(harness, empty, ports(never).ports)).toEqual({
      harness,
      state: "signed-out",
    });
  // No harness folder at all: not set up here.
  for (const harness of ["claude", "codex"] as const)
    expect(
      await read(harness, join(empty, "absent"), ports(never).ports),
    ).toEqual({ harness, state: "none" });
  // An expired Claude login is the harness's to renew: no request, no refresh.
  const expired = await login(".credentials.json", claudeLogin(now - 1));
  const expiredPorts = ports(never);
  expect(await read("claude", expired, expiredPorts.ports)).toEqual({
    harness: "claude",
    state: "sign-in",
  });
  expect(expiredPorts.calls).toEqual([]);
  // A refused login needs a sign-in; any other answer failed.
  const claude = await login(".credentials.json", claudeLogin());
  const codex = await login("auth.json", codexLogin());
  for (const [status, state] of [
    [401, "sign-in"],
    [403, "sign-in"],
    [429, "failed"],
    [500, "failed"],
  ] as const) {
    const { ports: p } = ports(() => respond(status, { error: MARK.body }));
    expect(await read("claude", claude, p)).toEqual({
      harness: "claude",
      state,
    });
    expect(await read("codex", codex, p)).toEqual({ harness: "codex", state });
  }
  // A Codex API-key login has no subscription windows: not applicable.
  const apiKey = await login("auth.json", {
    OPENAI_API_KEY: MARK.token,
    tokens: null,
  });
  expect(await read("codex", apiKey, ports(never).ports)).toEqual({
    harness: "codex",
    state: "none",
  });
});

test("Codex's chosen credential store: keyring and memory logins are not read, never called a sign-out", async () => {
  const never = () => {
    throw new Error("no request expected");
  };
  const config = async (root: string, text: string) => {
    await fs.writeFile(join(root, "config.toml"), text);
    return root;
  };
  // Keyring or memory only: no auth.json, and World does not read the keyring.
  for (const store of ["keyring", "ephemeral", "auto"])
    expect(
      await read(
        "codex",
        await config(
          await folder(),
          `model = "m"\ncli_auth_credentials_store = "${store}" # where\n`,
        ),
        ports(never).ports,
      ),
    ).toEqual({ harness: "codex", state: "store" });
  // Keyring even with a leftover auth.json: Codex itself ignores that file.
  const leftover = await config(
    await login("auth.json", codexLogin()),
    "cli_auth_credentials_store = 'keyring'\n",
  );
  const leftoverPorts = ports(never);
  expect(await read("codex", leftover, leftoverPorts.ports)).toEqual({
    harness: "codex",
    state: "store",
  });
  expect(leftoverPorts.calls).toEqual([]);
  // Auto keeps auth.json only when its keyring failed: then the file is read.
  const fallback = await config(
    await login("auth.json", codexLogin()),
    'cli_auth_credentials_store = "auto"\n',
  );
  const fallbackPorts = ports(() => respond(200, codexBody));
  expect((await read("codex", fallback, fallbackPorts.ports)).state).toBe(
    "read",
  );
  expect(fallbackPorts.calls).toHaveLength(1);
  // The file store (the default, explicit, or a key inside a table that is
  // not top level) without auth.json is a sign-out.
  for (const text of [
    'cli_auth_credentials_store = "file"\n',
    '[profiles.x]\ncli_auth_credentials_store = "keyring"\n',
  ])
    expect(
      await read(
        "codex",
        await config(await folder(), text),
        ports(never).ports,
      ),
    ).toEqual({ harness: "codex", state: "signed-out" });
  // Both outcomes cross the wire as a state only.
  expect(
    validateHostUsage({
      ...projection(),
      accounts: [{ harness: "codex", state: "store" }],
    }).accounts,
  ).toEqual([{ harness: "codex", state: "store" }]);
});

test("unexpected answers, oversized bodies, network errors and odd files fail closed", async () => {
  const claude = await login(".credentials.json", claudeLogin());
  const codex = await login("auth.json", codexLogin());
  const cases: [string, () => AccountResponse | Promise<AccountResponse>][] = [
    ["not JSON", () => respond(200, `<html>${MARK.body}</html>`)],
    ["no windows", () => respond(200, { other: MARK.body })],
    [
      "out of range",
      () =>
        respond(200, {
          five_hour: { utilization: 5000 },
          rate_limit: {
            primary_window: { used_percent: -3, limit_window_seconds: 60 },
          },
        }),
    ],
    ["too large", () => respond(200, "x".repeat(70_000))],
    ["network", () => Promise.reject(new Error(MARK.body))],
  ];
  for (const [name, answer] of cases)
    for (const [harness, root] of [
      ["claude", claude],
      ["codex", codex],
    ] as const) {
      const result = await read(harness, root, ports(answer).ports);
      expect({ name, result }).toEqual({
        name,
        result: { harness, state: "failed" },
      });
    }
  // A runtime without fetch cannot read: not applicable, never a guess.
  expect(
    await read(
      "codex",
      codex,
      ports(() => respond(200, codexBody), { fetch: undefined }).ports,
    ),
  ).toEqual({ harness: "codex", state: "none" });
  // A link or an oversized login file is never read.
  const linked = await folder();
  await fs.symlink(
    join(claude, ".credentials.json"),
    join(linked, ".credentials.json"),
  );
  expect(
    await read("claude", linked, ports(() => respond(200, claudeBody)).ports),
  ).toEqual({
    harness: "claude",
    state: "signed-out",
  });
  const huge = await login("auth.json", {
    pad: "x".repeat(70_000),
    ...codexLogin(),
  });
  expect(
    await read("codex", huge, ports(() => respond(200, codexBody)).ports),
  ).toEqual({
    harness: "codex",
    state: "signed-out",
  });
});

test("macOS reads Claude's login from its keychain item only when no folder is configured", async () => {
  const empty = await folder();
  const asked: string[] = [];
  const keychain = async (service: string) => {
    asked.push(service);
    return JSON.stringify(claudeLogin());
  };
  const mac = ports(() => respond(200, claudeBody), {
    platform: "darwin",
    keychain,
  });
  expect((await read("claude", empty, mac.ports)).state).toBe("read");
  expect(asked).toEqual(["Claude Code-credentials"]);
  // A configured folder is its own login: the keychain item is someone else's.
  const configured = ports(() => respond(200, claudeBody), {
    platform: "darwin",
    keychain,
    env: { CLAUDE_CONFIG_DIR: empty },
  });
  expect((await read("claude", empty, configured.ports)).state).toBe(
    "signed-out",
  );
  expect(asked).toHaveLength(1);
});

test("no credential, account ID, plan, email or raw answer leaves the read or survives validation", async () => {
  const claude = await login(".credentials.json", claudeLogin());
  const codex = await login("auth.json", codexLogin());
  const results = [
    await read("claude", claude, ports(() => respond(200, claudeBody)).ports),
    await read("codex", codex, ports(() => respond(200, codexBody)).ports),
    await read("claude", claude, ports(() => respond(401, MARK)).ports),
    await read("codex", codex, ports(() => respond(500, MARK)).ports),
  ];
  const host = validateHostUsage({
    ...projection(),
    accounts: results.slice(0, 2),
  });
  const wire = JSON.stringify({ results, host });
  for (const marker of Object.values(MARK)) expect(wire).not.toContain(marker);
  expect(wire).not.toContain(claude);
  // Validation refuses any extra field a host might add, e.g. a token; the
  // same entry without it passes.
  expect(
    validateHostUsage({
      ...projection(),
      accounts: [{ harness: "codex", state: "sign-in" }],
    }).accounts,
  ).toEqual([{ harness: "codex", state: "sign-in" }]);
  expect(() =>
    validateHostUsage({
      ...projection(),
      accounts: [{ harness: "codex", state: "sign-in", token: MARK.token }],
    }),
  ).toThrow();
  // Inside a reading only the numbers are rebuilt; anything else is dropped.
  const rebuilt = validateHostUsage({
    ...projection(),
    accounts: [
      {
        ...results[0],
        limit: {
          ...(results[0] as { limit: object }).limit,
          plan: MARK.plan,
        },
      },
    ],
  });
  expect(rebuilt.accounts).toEqual([results[0]!]);
  expect(JSON.stringify(rebuilt)).not.toContain(MARK.plan);
});

test("the exact host program reads both logins under Bun and Node and prints numbers only", async () => {
  const home = await folder();
  const claude = join(home, "claude"),
    codex = join(home, "codex");
  await fs.mkdir(claude);
  await fs.mkdir(codex);
  await fs.writeFile(
    join(claude, ".credentials.json"),
    JSON.stringify(claudeLogin()),
  );
  await fs.writeFile(join(codex, "auth.json"), JSON.stringify(codexLogin()));
  const before = {
    claude: await fs.readFile(join(claude, ".credentials.json"), "utf8"),
    codex: await fs.readFile(join(codex, "auth.json"), "utf8"),
  };
  // The host's fetch is replaced before the program runs: no network, and
  // each request is recorded where only this test reads it.
  const calls = join(home, "calls.jsonl");
  const stub = join(home, "stub.mjs");
  await fs.writeFile(
    stub,
    `import { appendFileSync } from "node:fs";
globalThis.fetch = async (url, init) => {
  appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ url, headers: init.headers }) + "\\n");
  return new Response(JSON.stringify(url.includes("anthropic") ? ${JSON.stringify(claudeBody)} : ${JSON.stringify(codexBody)}), { status: 200 });
};`,
  );
  for (const executable of [process.execPath, "node"]) {
    await fs.rm(calls, { force: true });
    const program = usageHostProgram({ now, accounts: ["claude", "codex"] });
    const proc = Bun.spawn(
      executable === "node"
        ? [executable, "--import", `file://${stub}`, "--input-type=module"]
        : [executable, "run", "--preload", stub, "-"],
      {
        env: {
          PATH: process.env.PATH,
          HOME: home,
          CLAUDE_CONFIG_DIR: claude,
          CODEX_HOME: codex,
        },
        stdin: Buffer.from(program),
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [exit, text, error] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    expect({ executable, error, exit }).toEqual({
      executable,
      error: "",
      exit: 0,
    });
    const result = validateHostUsage(JSON.parse(text));
    expect(result.accounts?.map((a) => [a.harness, a.state])).toEqual([
      ["claude", "read"],
      ["codex", "read"],
    ]);
    for (const marker of [...Object.values(MARK), home])
      expect(text).not.toContain(marker);
    // The credential went only to each harness's own endpoint, once.
    const sent = (await fs.readFile(calls, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(sent.map((c) => [c.url, c.headers.Authorization]).sort()).toEqual([
      ["https://api.anthropic.com/api/oauth/usage", `Bearer ${MARK.token}`],
      ["https://chatgpt.com/backend-api/wham/usage", `Bearer ${MARK.token}`],
    ]);
  }
  // The logins are untouched.
  expect(await fs.readFile(join(claude, ".credentials.json"), "utf8")).toBe(
    before.claude,
  );
  expect(await fs.readFile(join(codex, "auth.json"), "utf8")).toBe(
    before.codex,
  );
  expect((await fs.readdir(claude)).sort()).toEqual([".credentials.json"]);
  expect((await fs.readdir(codex)).sort()).toEqual(["auth.json"]);
});
