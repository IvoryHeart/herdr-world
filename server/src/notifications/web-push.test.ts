import { systemClock, systemScheduler } from "../service/ports";
import { memoryRuntimeStatus } from "../storage/testing/runtime-status";
import { expect, mock, test } from "bun:test";
import { createECDH, randomBytes } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as webpush from "web-push";
import {
  createWebPushService,
  taskPushPayload,
  pushSessionBinding,
  validatePushDevice,
  validatePushEndpoint,
  type PushTask,
} from "./web-push";
import { createAuthHandlers } from "../http/auth";
import { createLegacyConnectionRuntime } from "../connections/runtime";
import { createGuiSettingsStore } from "../config/gui-settings";
import { openVault } from "../vault/vault";

const settings = createGuiSettingsStore(
  join(mkdtempSync(join(tmpdir(), "runtime-settings-")), "settings.json"),
);

function device(id = "device-1") {
  const key = createECDH("prime256v1");
  key.generateKeys();
  return {
    subscription: {
      endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
      keys: {
        p256dh: key.getPublicKey().toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
      },
    },
    preferences: { completed: true, blocked: true },
  };
}
const task: PushTask = {
  kind: "blocked",
  connectionId: "alpha",
  runtimeGeneration: 3,
  workspaceId: "w1",
  paneId: "p1",
  agentSessionId: "synthetic-original",
  agent: "Example agent",
};

test("push tasks with unknown original sessions cannot redirect clicks to a reused pane", () => {
  const payload = taskPushPayload({ ...task, agentSessionId: undefined });
  expect(payload.target).toBeNull();
  expect(payload.body).toContain("session identity is unavailable");
});
function request(
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return new Request("https://herdr-world.example/api/notifications/push", {
    method,
    headers: {
      "content-type": "application/json",
      "x-herdr-world-push": "1",
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function fixture(
  send: typeof webpush.sendNotification = mock(async () => ({
    statusCode: 201,
    body: "",
    headers: {},
  })),
) {
  const dir = mkdtempSync(join(tmpdir(), "herdr-world-push-"));
  const path = join(dir, "web-push.json");
  const warn = mock();
  const options = { path, subject: "mailto:operator@example.com", send, warn };
  const service = createWebPushService(options);
  return {
    service,
    options,
    path,
    warn,
    cleanup() {
      service.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test.each([
  [undefined, "https://github.com/IvoryHeart/herdr-world/issues"],
  ["mailto:operator@example.com", "mailto:operator@example.com"],
  ["", null],
  ["invalid-subject", null],
])(
  "push subject %s uses the default, override, or disables delivery",
  async (subject, expected) => {
    const previous = process.env.HERDR_WORLD_WEB_PUSH_SUBJECT;
    const legacy = process.env.HERDR_GUI_WEB_PUSH_SUBJECT;
    const dir = mkdtempSync(join(tmpdir(), "herdr-world-push-default-"));
    const path = join(dir, "web-push.json");
    const send = mock(async () => ({ statusCode: 201, body: "", headers: {} }));
    let service: ReturnType<typeof createWebPushService> | undefined;
    try {
      delete process.env.HERDR_GUI_WEB_PUSH_SUBJECT;
      if (subject === undefined)
        delete process.env.HERDR_WORLD_WEB_PUSH_SUBJECT;
      else process.env.HERDR_WORLD_WEB_PUSH_SUBJECT = subject;
      service = createWebPushService({ path, send });
      const config = await (await service.handle(request())).json();
      expect(config.available).toBe(expected !== null);
      expect(existsSync(path)).toBe(expected !== null);
      expect(send).not.toHaveBeenCalled();
      if (expected !== null) {
        service.notify(task, () => true);
        expect(send).not.toHaveBeenCalled();
        expect((await service.handle(request("POST", device()))).status).toBe(
          200,
        );
        service.notify(task, () => true);
        expect(send).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledWith(
          expect.anything(),
          expect.any(String),
          expect.objectContaining({
            vapidDetails: expect.objectContaining({ subject: expected }),
          }),
        );
      } else {
        expect(config.publicKey).toBeNull();
        expect((await service.handle(request("POST", device()))).status).toBe(
          503,
        );
        service.notify(task, () => true);
        expect(send).not.toHaveBeenCalled();
      }
    } finally {
      service?.stop();
      if (previous === undefined)
        delete process.env.HERDR_WORLD_WEB_PUSH_SUBJECT;
      else process.env.HERDR_WORLD_WEB_PUSH_SUBJECT = previous;
      if (legacy === undefined) delete process.env.HERDR_GUI_WEB_PUSH_SUBJECT;
      else process.env.HERDR_GUI_WEB_PUSH_SUBJECT = legacy;
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("rejects SSRF destinations, credentials, malformed keys and oversized endpoints", () => {
  const authenticated = new URL("https://fcm.googleapis.com/a");
  authenticated.username = "example-user";
  authenticated.password = randomBytes(16).toString("hex");
  for (const endpoint of [
    "http://fcm.googleapis.com/a",
    "https://127.0.0.1/a",
    "https://localhost/a",
    "https://fcm.googleapis.com.evil.example/a",
    "https://fcm.googleapis.com:8443/a",
    authenticated.href,
    "https://fcm.googleapis.com/" + "a".repeat(4096),
    "https://fcm.googleapis.com/a#x",
    "https://push.apple.com.evil.example/a",
  ])
    expect(() => validatePushEndpoint(endpoint)).toThrow();
  for (const endpoint of [
    "https://web.push.apple.com/a",
    "https://updates.push.services.mozilla.com/wpush/v2/a",
    "https://wns.notify.windows.com/a",
  ])
    expect(validatePushEndpoint(endpoint)).toBe(endpoint);
  const input = device();
  expect(validatePushDevice(input)).toEqual(input);
  expect(() =>
    validatePushDevice({ ...input, preferences: { completed: true } }),
  ).toThrow();
  expect(() =>
    validatePushDevice({
      ...input,
      subscription: {
        ...input.subscription,
        keys: { p256dh: "A".repeat(87), auth: input.subscription.keys.auth },
      },
    }),
  ).toThrow();
});

test("authenticated, non-CSRF device mutations persist privately across restart and revoke independently", async () => {
  const f = fixture();
  try {
    const auth = createAuthHandlers({
      sessionSecret: randomBytes(32).toString("hex"),
      password: randomBytes(32).toString("hex"),
    });
    const handle = (req: Request) =>
      auth.isAuthed(req)
        ? f.service.handle(req)
        : Promise.resolve(new Response("unauthorized", { status: 401 }));
    expect((await handle(request())).status).toBe(401);
    const first = device("first"),
      second = device("second");
    expect(
      (
        await f.service.handle(
          request("POST", first, { "x-herdr-world-push": "" }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await f.service.handle(
          request("POST", first, { "sec-fetch-site": "cross-site" }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await f.service.handle(request("POST", "x".repeat(17000)))).status,
    ).toBe(400);
    expect((await f.service.handle(request("POST", first))).status).toBe(200);
    expect((await f.service.handle(request("POST", second))).status).toBe(200);
    const before = await (await f.service.handle(request())).json();
    expect(before.available).toBe(true);
    expect(Object.keys(before).sort()).toEqual(["available", "publicKey"]);
    if (process.platform !== "win32")
      expect(statSync(f.path).mode & 0o777).toBe(0o600);
    const reloaded = createWebPushService(f.options);
    expect(await (await reloaded.handle(request())).json()).toEqual(before);
    expect(
      (
        await reloaded.handle(
          request("DELETE", { endpoint: first.subscription.endpoint }),
        )
      ).status,
    ).toBe(200);
    const data = JSON.parse(readFileSync(f.path, "utf8"));
    expect(data.devices).toEqual([second]);
    expect(data.publicKey).toBe(before.publicKey);
    reloaded.stop();
  } finally {
    f.cleanup();
  }
});

test("logout revokes session-bound devices before later notifications are delivered", async () => {
  const sentEndpoints: string[] = [];
  const send = mock(async (subscription: webpush.PushSubscription) => {
    sentEndpoints.push(subscription.endpoint);
    return { statusCode: 201, body: "", headers: {} };
  });
  const f = fixture(send);
  try {
    const loggedOut = device("logged-out");
    const otherSession = device("other-session");
    const legacy = device("legacy");
    await f.service.handle(request("POST", loggedOut), "session-a");
    await f.service.handle(request("POST", otherSession), "session-b");
    await f.service.handle(request("POST", legacy));

    f.service.revokeSession("session-a");
    f.service.notify(task, () => true);
    await Promise.resolve();

    expect(send).toHaveBeenCalledTimes(1);
    expect(sentEndpoints).toEqual([otherSession.subscription.endpoint]);
    expect(JSON.parse(readFileSync(f.path, "utf8")).devices).toEqual([
      { ...otherSession, sessionBinding: pushSessionBinding("session-b") },
    ]);
  } finally {
    f.cleanup();
  }
});

test("a focus session holds pushes: none queue while held, and they resume after", async () => {
  const send = mock(async () => ({ statusCode: 201, body: "", headers: {} }));
  const dir = mkdtempSync(join(tmpdir(), "herdr-world-push-focus-"));
  let held = true;
  const service = createWebPushService({
    path: join(dir, "web-push.json"),
    subject: "mailto:operator@example.com",
    send,
    held: () => held,
  });
  try {
    await service.handle(request("POST", device("phone")));
    service.notify(task, () => true);
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(0);
    held = false;
    service.notify(task, () => true);
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    service.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("completion and blocked preferences, stale runtimes and expired endpoints are isolated", async () => {
  const calls: Array<{ endpoint: string; payload: string }> = [];
  const expired = Promise.withResolvers<void>();
  const f = fixture(async (subscription, payload, options) => {
    calls.push({ endpoint: subscription.endpoint, payload: String(payload) });
    expect(options).toMatchObject({
      TTL: 300,
      timeout: 10000,
      urgency: "high",
    });
    const details = webpush.generateRequestDetails(
      subscription,
      payload ?? undefined,
      options,
    );
    expect(details.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(details.headers.Authorization).toContain("vapid ");
    if (subscription.endpoint.endsWith("expired")) {
      expired.resolve();
      throw { statusCode: 410 };
    }
    return { statusCode: 201, body: "", headers: {} };
  });
  try {
    const completed = device("completed");
    completed.preferences.blocked = false;
    const blocked = device("blocked");
    blocked.preferences.completed = false;
    for (const item of [completed, blocked, device("expired")])
      await f.service.handle(request("POST", item));
    f.service.notify(task, () => false);
    expect(calls).toHaveLength(0);
    f.service.notify(task, () => true);
    await expired.promise;
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(calls.map((call) => call.endpoint.split("/").at(-1))).toEqual([
      "blocked",
      "expired",
    ]);
    const payload = JSON.parse(calls[0]!.payload);
    expect(payload.title).toContain("needs input");
    expect(payload.target).toEqual({
      connectionId: "alpha",
      runtimeGeneration: 3,
      workspaceId: "w1",
      paneId: "p1",
      agentSessionId: "synthetic-original",
    });
    expect(JSON.parse(readFileSync(f.path, "utf8")).devices).toHaveLength(2);
    f.service.notify({ ...task, kind: "completed" }, () => true);
    expect(calls.at(-1)?.endpoint).toBe(completed.subscription.endpoint);
    await f.service.handle(
      request("DELETE", { endpoint: completed.subscription.endpoint }),
    );
    f.service.notify({ ...task, kind: "completed" }, () => true);
    expect(calls).toHaveLength(3);
  } finally {
    f.cleanup();
  }
});

test.each([
  [{}, "Example agent · w1 · p1"],
  [
    {
      connectionId: "legacy-default",
      workspaceLabel: "Agents",
      tabLabel: "Peter",
    },
    "Example agent · Agents · Peter",
  ],
  [
    { connectionLabel: "Remote", workspaceLabel: "Agents", tabLabel: "Peter" },
    "Example agent · Remote · Agents · Peter",
  ],
  [
    { connectionId: "legacy-default", connectionLabel: "Default", tabId: "t1" },
    "Example agent · Default · w1 · t1",
  ],
  [
    { workspaceLabel: "  ", tabLabel: "", tabId: "t1" },
    "Example agent · w1 · t1",
  ],
  [
    { workspaceLabel: "工作区".repeat(80), tabLabel: "Peter".repeat(80) },
    `Example agent · ${"工作区".repeat(80).slice(0, 80)} · ${"Peter".repeat(80).slice(0, 80)}`,
  ],
] satisfies Array<[Partial<PushTask>, string]>)(
  "push body uses labels with ID fallbacks: %j",
  async (labels, body) => {
    const payloads: string[] = [];
    const f = fixture(async (_subscription, payload) => {
      payloads.push(String(payload));
      return { statusCode: 201, body: "", headers: {} };
    });
    try {
      await f.service.handle(request("POST", device()));
      for (const kind of ["blocked", "completed"] as const) {
        const input = { ...task, ...labels, kind };
        f.service.notify(input, () => true);
        expect(JSON.parse(payloads.at(-1)!)).toEqual({
          title:
            kind === "blocked"
              ? "Herdr World agent needs input"
              : "Herdr World task completed",
          body,
          tag: JSON.stringify([
            "herdr-world-task",
            input.connectionId,
            3,
            "p1",
          ]),
          target: {
            connectionId: input.connectionId,
            runtimeGeneration: 3,
            workspaceId: "w1",
            paneId: "p1",
            agentSessionId: "synthetic-original",
          },
        });
      }
    } finally {
      f.cleanup();
    }
  },
);

test("native delivery uses encrypted fetch with a hard deadline and no redirects", async () => {
  const f = fixture();
  const originalFetch = globalThis.fetch;
  const delivered = Promise.withResolvers<void>();
  let captured: RequestInit | undefined;
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: async (_url: string, init: RequestInit) => {
      captured = init;
      delivered.resolve();
      return new Response(null, { status: 201 });
    },
  });
  const service = createWebPushService({ ...f.options, send: undefined });
  try {
    await service.handle(request("POST", device()));
    service.notify(task, () => true);
    await delivered.promise;
    expect(captured?.redirect).toBe("error");
    expect(captured?.signal).toBeInstanceOf(AbortSignal);
    expect(captured?.headers).toMatchObject({
      "Content-Encoding": "aes128gcm",
    });
    expect(captured?.body).toBeInstanceOf(Uint8Array);
    expect(
      Buffer.from(captured?.body as Uint8Array).includes(
        Buffer.from("Example agent"),
      ),
    ).toBe(false);
  } finally {
    service.stop();
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: originalFetch,
    });
    f.cleanup();
  }
});

test("bounded delivery concurrency discards revoked and stale queued tasks", async () => {
  const gate = Promise.withResolvers<void>();
  const send = mock(async () => {
    await gate.promise;
    return { statusCode: 201, body: "", headers: {} };
  });
  const f = fixture(send);
  let current = true;
  try {
    const devices = Array.from({ length: 6 }, (_, index) =>
      device(String(index)),
    );
    for (const item of devices) await f.service.handle(request("POST", item));
    f.service.notify(task, () => current);
    expect(send).toHaveBeenCalledTimes(4);
    await f.service.handle(
      request("DELETE", { endpoint: devices[4]!.subscription.endpoint }),
    );
    current = false;
    gate.resolve();
    for (let index = 0; index < 20; index++) await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(4);
    f.service.stop();
    f.service.notify(task, () => true);
    expect(send).toHaveBeenCalledTimes(4);
  } finally {
    gate.resolve();
    f.cleanup();
  }
});

/** The vault beside the fixture's registry, with the keychain off. */
const vaultBeside = (path: string) =>
  openVault({ path: join(dirname(path), "vault.json"), keyStore: null });

test("keeps the private key in World's vault, never in the registry file", async () => {
  const send = mock(async () => ({ statusCode: 201, body: "", headers: {} }));
  const f = fixture(send);
  try {
    const stored = JSON.parse(readFileSync(f.path, "utf8"));
    expect(Object.keys(stored).sort()).toEqual([
      "devices",
      "publicKey",
      "version",
    ]);
    const privateKey = vaultBeside(f.path).get("push.vapid");
    expect(privateKey).toMatch(/^[\w-]{43}$/);
    expect(
      readFileSync(join(dirname(f.path), "vault.json"), "utf8"),
    ).not.toContain(privateKey!);
    expect((await f.service.handle(request("POST", device()))).status).toBe(
      200,
    );
    // Saving a device keeps the key out of the file too.
    expect(readFileSync(f.path, "utf8")).not.toContain(privateKey!);
    f.service.notify(task, () => true);
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    const settings = (send.mock.calls[0] as unknown[])[2] as {
      vapidDetails: { publicKey: string; privateKey: string };
    };
    expect(settings.vapidDetails).toMatchObject({
      publicKey: stored.publicKey,
      privateKey,
    });
  } finally {
    f.cleanup();
  }
});

test("moves an older registry's private key into the vault and keeps its devices", async () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-world-push-legacy-"));
  const path = join(dir, "web-push.json");
  const keys = webpush.generateVAPIDKeys();
  const enrolled = validatePushDevice(device("enrolled"));
  writeFileSync(
    path,
    JSON.stringify({ version: 1, ...keys, devices: [enrolled] }),
    { mode: 0o600 },
  );
  const send = mock(async () => ({ statusCode: 201, body: "", headers: {} }));
  const warn = mock();
  const service = createWebPushService({
    path,
    subject: "mailto:operator@example.com",
    send,
    warn,
  });
  try {
    expect(await (await service.handle(request())).json()).toEqual({
      available: true,
      publicKey: keys.publicKey,
    });
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
      version: 1,
      publicKey: keys.publicKey,
      devices: [enrolled],
    });
    expect(vaultBeside(path).get("push.vapid")).toBe(keys.privateKey);
    expect(vaultBeside(path).status().moved).toContain("Web Push private key");
    service.notify(task, () => true);
    await Promise.resolve();
    expect(
      (
        (send.mock.calls[0] as unknown[])[2] as {
          vapidDetails: { privateKey: string };
        }
      ).vapidDetails.privateKey,
    ).toBe(keys.privateKey);
    expect(warn).not.toHaveBeenCalled();
  } finally {
    service.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an older registry keeps its private key until the vault takes it", async () => {
  // A vault whose key is in a keychain this World can't reach (unit runs keep
  // the keychain off), sealed elsewhere so no key is cached for its path.
  const sealed = mkdtempSync(join(tmpdir(), "herdr-world-push-sealed-"));
  const items = new Map<string, string>();
  openVault({
    path: join(sealed, "vault.json"),
    keyStore: {
      label: "the test keychain",
      probe: () => "unlocked",
      read: (account) => items.get(account) ?? null,
      write: (account, value) => void items.set(account, value),
      remove: (account) => void items.delete(account),
    },
  }).set("jira.token", "synthetic-jira-token");
  const dir = mkdtempSync(join(tmpdir(), "herdr-world-push-locked-"));
  copyFileSync(join(sealed, "vault.json"), join(dir, "vault.json"));
  rmSync(sealed, { recursive: true, force: true });
  const path = join(dir, "web-push.json");
  const keys = webpush.generateVAPIDKeys();
  writeFileSync(path, JSON.stringify({ version: 1, ...keys, devices: [] }), {
    mode: 0o600,
  });
  const options = {
    path,
    subject: "mailto:operator@example.com",
    send: mock(async () => ({ statusCode: 201, body: "", headers: {} })),
    warn: mock(),
  };
  const service = createWebPushService(options);
  try {
    expect(vaultBeside(path).state()).toBe("locked");
    // The older file still signs pushes while the vault is locked.
    expect((await (await service.handle(request())).json()).available).toBe(
      true,
    );
    expect((await service.handle(request("POST", device()))).status).toBe(200);
    // Saving the device keeps the only durable copy of the private key.
    const stored = JSON.parse(readFileSync(path, "utf8"));
    expect(stored.privateKey).toBe(keys.privateKey);
    expect(stored.devices).toHaveLength(1);
    service.stop();
    const restarted = createWebPushService(options);
    expect(await (await restarted.handle(request())).json()).toEqual({
      available: true,
      publicKey: keys.publicKey,
    });
    restarted.stop();
  } finally {
    service.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a registry whose private key is not in the vault disables push and is kept", async () => {
  const f = fixture();
  try {
    f.service.stop();
    vaultBeside(f.path).set("push.vapid", undefined);
    const before = readFileSync(f.path, "utf8");
    const failed = createWebPushService(f.options);
    expect(await (await failed.handle(request())).json()).toEqual({
      available: false,
      publicKey: null,
    });
    expect(readFileSync(f.path, "utf8")).toBe(before);
    expect(f.warn).toHaveBeenCalled();
    // A key of another pair is refused as well, never used to sign.
    vaultBeside(f.path).set(
      "push.vapid",
      webpush.generateVAPIDKeys().privateKey,
    );
    const mismatched = createWebPushService(f.options);
    expect((await (await mismatched.handle(request())).json()).available).toBe(
      false,
    );
    expect(readFileSync(f.path, "utf8")).toBe(before);
    failed.stop();
    mismatched.stop();
  } finally {
    f.cleanup();
  }
});

test("corrupt private data is preserved and disables push instead of rotating keys", async () => {
  const f = fixture();
  try {
    f.service.stop();
    writeFileSync(f.path, "invalid registry");
    const failed = createWebPushService(f.options);
    expect(await (await failed.handle(request())).json()).toEqual({
      available: false,
      publicKey: null,
    });
    expect(readFileSync(f.path, "utf8")).toBe("invalid registry");
    expect(f.warn).toHaveBeenCalled();
    expect((await failed.handle(request("POST", device()))).status).toBe(503);
    failed.stop();
  } finally {
    f.cleanup();
  }
});

test.each(["older first", "newer first"])(
  "pending label lookups only publish the latest task per pane: %s",
  async (order) => {
    const payloads: Array<{ title: string; target: { paneId: string } }> = [];
    const f = fixture(async (_subscription, payload) => {
      payloads.push(JSON.parse(String(payload)));
      return { statusCode: 201, body: "", headers: {} };
    });
    const lookups = Array.from({ length: 4 }, () =>
      Promise.withResolvers<{ workspace: { label: string } }>(),
    );
    let lookupIndex = 0;
    const runtime = createLegacyConnectionRuntime({
      clock: systemClock,
      scheduler: systemScheduler,
      runtimeStatus: memoryRuntimeStatus(),
      settings,
      config: {
        socketPath: join(dirname(f.path), "control.sock"),
        clientSocketPath: join(dirname(f.path), "client.sock"),
        hasExplicitSocketPath: true,
        hasExplicitClientSocketPath: true,
      },
      safeSend: () => {
        throw new Error("No browser clients expected");
      },
      clientLabel: () => "test",
      markRpcError() {},
      onEvent() {},
      onTaskEvent: (event) =>
        f.service.notify(
          { ...event, connectionId: "alpha", runtimeGeneration: 3 },
          () => true,
        ),
    });
    runtime.herdr.call = async (method) => {
      if (method === "workspace.get") return lookups[lookupIndex++]!.promise;
      expect(method).toBe("tab.list");
      return { tabs: [{ tab_id: "t1", workspace_id: "w1", label: "Peter" }] };
    };
    function status(paneId: string, agentStatus: string) {
      runtime.herdr.emit("event", {
        event: "pane.agent_status_changed",
        data: {
          pane_id: paneId,
          workspace_id: "w1",
          tab_id: "t1",
          agent: "Example agent",
          agent_status: agentStatus,
          agent_session: { value: `synthetic-${paneId}` },
        },
      });
    }
    async function finishLookup(index: number) {
      lookups[index]!.resolve({ workspace: { label: "Agents" } });
      // Drain the lookup/callback microtasks, including any unwanted delivery.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    try {
      await f.service.handle(request("POST", device()));
      status("p1", "working");
      status("p1", "blocked");
      status("p1", "working");
      status("p1", "done");
      status("p2", "working");
      status("p2", "blocked");
      expect(lookupIndex).toBe(3);
      await finishLookup(2);
      expect(payloads.map((payload) => payload.target.paneId)).toEqual(["p2"]);
      const indexes = order === "older first" ? [0, 1] : [1, 0];
      await finishLookup(indexes[0]!);
      expect(payloads).toHaveLength(order === "older first" ? 1 : 2);
      await finishLookup(indexes[1]!);
      expect(
        payloads.map((payload) => [payload.target.paneId, payload.title]),
      ).toEqual([
        ["p2", "Herdr World agent needs input"],
        ["p1", "Herdr World task completed"],
      ]);
      status("p1", "working");
      status("p1", "blocked");
      expect(lookupIndex).toBe(4);
      await runtime.stop();
      await finishLookup(3);
      expect(payloads).toHaveLength(2);
    } finally {
      await runtime.stop();
      for (const lookup of lookups)
        lookup.resolve({ workspace: { label: "Agents" } });
      f.cleanup();
    }
  },
);

test.each([
  "labels",
  "renamed",
  "missing",
  "malformed",
  "workspace failure",
  "tab failure",
])("runtime resolves push labels without browser clients: %s", async (mode) => {
  const sent = Promise.withResolvers<string>();
  const f = fixture(async (_subscription, payload) => {
    sent.resolve(String(payload));
    return { statusCode: 201, body: "", headers: {} };
  });
  const pane = {
    pane_id: "p1",
    workspace_id: "w1",
    tab_id: "t1",
    agent: "Example agent",
    agent_status: "working",
    agent_session: { value: "synthetic-original" },
  };
  let workspaceLabel = "Agents";
  let tabLabel = "Peter";
  const subscribed = Promise.withResolvers<void>();
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: join(dirname(f.path), "control.sock"),
      clientSocketPath: join(dirname(f.path), "client.sock"),
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => {
      throw new Error("No browser clients expected");
    },
    clientLabel: () => "test",
    markRpcError() {},
    onEvent() {},
    onTaskEvent: (event) =>
      f.service.notify(
        { ...event, connectionId: "alpha", runtimeGeneration: 3 },
        () => true,
      ),
  });
  runtime.workspaceAutoSync.start = () => {};
  runtime.herdr.call = async (method, params, timeout) => {
    if (method === "pane.list") return { panes: [pane] };
    expect(params).toEqual({ workspace_id: "w1" });
    expect(timeout).toBe(5000);
    if (method === "workspace.get") {
      if (mode === "workspace failure") throw new Error("offline");
      return {
        workspace: {
          label:
            mode === "missing"
              ? " "
              : mode === "malformed"
                ? 42
                : workspaceLabel,
        },
      };
    }
    expect(method).toBe("tab.list");
    if (mode === "tab failure") throw new Error("offline");
    return {
      tabs:
        mode === "malformed"
          ? {}
          : [
              null,
              { tab_id: "other", workspace_id: "w1", label: "Wrong tab" },
              { tab_id: "t1", workspace_id: "other", label: "Wrong workspace" },
              {
                tab_id: "t1",
                workspace_id: "w1",
                label: mode === "missing" ? "" : tabLabel,
              },
            ],
    };
  };
  runtime.herdr.subscribe = (types) => {
    const closed = Promise.withResolvers<void>();
    if (
      types.some(
        (value) =>
          typeof value === "object" &&
          value.type === "pane.agent_status_changed",
      )
    )
      subscribed.resolve();
    return {
      ready: Promise.resolve(),
      closed: closed.promise,
      close: () => closed.resolve(),
    };
  };
  try {
    await f.service.handle(request("POST", device()));
    runtime.startBackground();
    await subscribed.promise;
    if (mode === "renamed") {
      workspaceLabel = "Renamed workspace";
      tabLabel = "Renamed tab";
    }
    runtime.herdr.emit("event", {
      event: "pane.agent_status_changed",
      data: {
        pane_id: "p1",
        workspace_id: "w1",
        agent_status: "blocked",
      },
    });
    const payload = JSON.parse(await sent.promise);
    expect(payload.title).toBe("Herdr World agent needs input");
    expect(payload.body).toBe(
      mode === "missing" || mode === "malformed"
        ? "Example agent · w1 · t1"
        : mode === "workspace failure"
          ? "Example agent · w1 · Peter"
          : mode === "tab failure"
            ? "Example agent · Agents · t1"
            : `Example agent · ${workspaceLabel} · ${tabLabel}`,
    );
    await runtime.stop();
    f.service.stop();
  } finally {
    await runtime.stop();
    f.cleanup();
  }
});

test("push payload keeps the status wording and target", () => {
  expect(taskPushPayload(task)).toEqual({
    title: "Herdr World agent needs input",
    body: "Example agent \u00b7 w1 \u00b7 p1",
    tag: JSON.stringify(["herdr-world-task", "alpha", 3, "p1"]),
    target: {
      connectionId: "alpha",
      runtimeGeneration: 3,
      workspaceId: "w1",
      paneId: "p1",
      agentSessionId: "synthetic-original",
    },
  });
});

test("push payload uses Herdr text and tolerates pane-less alerts", () => {
  expect(
    taskPushPayload({
      ...task,
      kind: "completed",
      title: "claude finished",
      body: "cvision \u00b7 tab 2",
    }),
  ).toMatchObject({
    title: "claude finished",
    body: "cvision \u00b7 tab 2",
    target: { paneId: "p1" },
  });
  const paneless: PushTask = {
    kind: "blocked",
    connectionId: "alpha",
    runtimeGeneration: 3,
    agent: "Example agent",
  };
  expect(taskPushPayload({ ...paneless, title: "codex needs input" })).toEqual({
    title: "codex needs input",
    body: "Example agent",
    tag: JSON.stringify(["herdr-world-task", "alpha", 3, "codex needs input"]),
    target: null,
  });
});

test("a stopped service keeps its push registry as it was", async () => {
  const f = fixture();
  try {
    expect((await f.service.handle(request("POST", device()))).status).toBe(
      200,
    );
    const before = readFileSync(f.path, "utf8");
    f.service.stop();
    // A registration admitted before stop and finished after it.
    expect(
      (await f.service.handle(request("POST", device("second")))).status,
    ).toBe(500);
    // Logout turns this refusal into a 503 (service/listener.ts).
    expect(() => f.service.revokeSession("session-token")).toThrow(
      "World storage is closed",
    );
    expect(readFileSync(f.path, "utf8")).toBe(before);
  } finally {
    f.cleanup();
  }
});
