import { createECDH, createHash, ECDH, randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import * as webpush from "web-push";
import type { AssistantTaskNotification } from "../../../shared/assistant";
import {
  assertSafeDataPath,
  dataRoot,
  publishDataFile,
} from "../config/data-paths";
import type { DataPaths } from "../config/data-paths";
import { worldEnv } from "../config/environment";
import { readJsonBody } from "../http/json-body";
import { type LegacySecret, type Vault, worldVault } from "../vault/vault";
import type { TaskEvent } from "./task-events";

export interface PushPreferences {
  completed: boolean;
  blocked: boolean;
}
export interface Device {
  subscription: webpush.PushSubscription;
  preferences: PushPreferences;
  /** Non-reversible binding for the auth session that enrolled this browser. */
  sessionBinding?: string;
}
/** `web-push.json`; its private key is kept in World's vault (`push.vapid`). */
export interface Registry {
  version: 1;
  publicKey: string;
  devices: Device[];
}
/** Older releases also kept the private key in the file. */
type StoredRegistry = Registry & { privateKey?: string };
export interface PushTask extends TaskEvent {
  connectionId: string;
  connectionLabel?: string;
  runtimeGeneration: number;
}
type PushNotification = PushTask | AssistantTaskNotification;
const MAX_DEVICES = 128;
const MAX_BODY_BYTES = 16 * 1024;
const PUSH_SESSION_BINDING_DOMAIN = "herdr-world:web-push-session:v1\0";
const PUSH_SESSION_BINDING_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** @internal Derive a non-bearer registry key from the reusable authentication cookie. */
export function pushSessionBinding(sessionToken: string): string {
  return createHash("sha256")
    .update(PUSH_SESSION_BINDING_DOMAIN)
    .update(sessionToken)
    .digest("base64url");
}

function clip(value: string, max = 80) {
  return value.slice(0, max);
}

/** @internal The JSON message the service worker renders for one device delivery. */
export function taskPushPayload(task: PushNotification) {
  if ("task_id" in task)
    return {
      title: task.title,
      body: task.body,
      tag: JSON.stringify(["roamgate-ranger-task", task.task_id, task.run_id]),
      target: {
        type: "ranger_task",
        taskId: task.task_id,
        runId: task.run_id,
      },
    };
  const target =
    task.workspaceId && task.paneId && task.agentSessionId
      ? {
          connectionId: task.connectionId,
          runtimeGeneration: task.runtimeGeneration,
          workspaceId: task.workspaceId,
          paneId: task.paneId,
          ...(task.agentSessionId
            ? { agentSessionId: task.agentSessionId }
            : {}),
        }
      : null;
  // Status-derived tasks carry labels resolved by the runtime, with ID fallbacks.
  const fallbackBody = [
    task.agent,
    task.connectionLabel?.trim(),
    task.workspaceLabel?.trim() || task.workspaceId,
    task.tabLabel?.trim() || task.tabId || task.paneId,
  ]
    .filter((part): part is string => !!part)
    .map((part) => clip(part))
    .join(" \u00b7 ");
  return {
    title:
      task.title ??
      (task.kind === "blocked"
        ? "Herdr World agent needs input"
        : task.kind === "message"
          ? "Herdr World message for you"
          : "Herdr World task completed"),
    body:
      task.paneId && !task.agentSessionId
        ? `${task.body ?? fallbackBody} · Original agent session identity is unavailable; open the app to inspect current work.`
        : (task.body ?? fallbackBody),
    tag: JSON.stringify([
      "herdr-world-task",
      task.connectionId,
      task.runtimeGeneration,
      task.paneId ?? task.title ?? task.kind,
    ]),
    target,
  };
}

function notificationPreference(task: PushNotification): keyof PushPreferences {
  return "task_id" in task
    ? task.status === "succeeded"
      ? "completed"
      : "blocked"
    : // A message for the owner follows the completed switch, as before.
      task.kind === "message"
      ? "completed"
      : task.kind;
}

/** @internal Only browser push providers are valid outbound destinations, never arbitrary URLs. */
export function validatePushEndpoint(value: unknown): string {
  if (typeof value !== "string" || value.length > 4096)
    throw new Error("Invalid push endpoint");
  const url = new URL(value);
  const host = url.hostname;
  const allowed =
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host === "web.push.apple.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com");
  if (
    !allowed ||
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new Error("Unsupported push provider");
  return url.href;
}

function keyBytes(value: unknown, length: number): Buffer {
  if (typeof value !== "string" || !/^[\w-]+$/.test(value))
    throw new Error("Invalid push key");
  const bytes = Buffer.from(value, "base64url");
  if (bytes.length !== length || bytes.toString("base64url") !== value)
    throw new Error("Invalid push key");
  return bytes;
}

/** @internal */
export function validatePushDevice(value: unknown): Device {
  const input = value as Device | null;
  const subscription = input?.subscription;
  const preferences = input?.preferences;
  const sessionBinding = input?.sessionBinding;
  if (
    !subscription ||
    typeof preferences?.completed !== "boolean" ||
    typeof preferences.blocked !== "boolean" ||
    (sessionBinding !== undefined &&
      (typeof sessionBinding !== "string" ||
        !PUSH_SESSION_BINDING_PATTERN.test(sessionBinding)))
  )
    throw new Error("Invalid push preferences");
  const endpoint = validatePushEndpoint(subscription.endpoint);
  const p256dh = keyBytes(subscription.keys?.p256dh, 65);
  if (p256dh[0] !== 4) throw new Error("Invalid push key");
  ECDH.convertKey(p256dh, "prime256v1");
  keyBytes(subscription.keys?.auth, 16);
  return {
    subscription: {
      endpoint,
      keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    },
    preferences: {
      completed: preferences.completed,
      blocked: preferences.blocked,
    },
    ...(sessionBinding === undefined ? {} : { sessionBinding }),
  };
}

/** An empty subject disables push; unset restores the project contact. */
export function webPushSubject(
  environment: Record<string, string | undefined> = process.env,
): string {
  return (
    worldEnv("WEB_PUSH_SUBJECT", environment) ??
    "https://github.com/IvoryHeart/herdr-world/issues"
  );
}

export function webPushPath(
  environment: Record<string, string | undefined> = process.env,
  root = dataRoot(),
): string {
  return worldEnv("WEB_PUSH_PATH", environment) ?? join(root, "web-push.json");
}

export function assertValidPushSubject(subject: string): void {
  const contact = new URL(subject);
  if (
    !(
      contact.protocol === "https:" ||
      (contact.protocol === "mailto:" && contact.pathname.includes("@"))
    )
  )
    throw new Error("Invalid VAPID subject");
}

function assertKeyPair(privateKey: string | undefined, publicKey: string) {
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(keyBytes(privateKey, 32));
  if (ecdh.getPublicKey().toString("base64url") !== publicKey)
    throw new Error("Invalid VAPID key pair");
}

function readStoredRegistry(path: string): StoredRegistry {
  assertSafeDataPath(path);
  if (statSync(path).size > 1024 * 1024)
    throw new Error("Push registry too large");
  const stored = JSON.parse(readFileSync(path, "utf8")) as StoredRegistry;
  if (
    stored?.version !== 1 ||
    typeof stored.publicKey !== "string" ||
    !Array.isArray(stored.devices) ||
    stored.devices.length > MAX_DEVICES
  )
    throw new Error("Invalid push registry");
  keyBytes(stored.publicKey, 65);
  if (stored.privateKey !== undefined)
    assertKeyPair(stored.privateKey, stored.publicKey);
  return {
    version: 1,
    publicKey: stored.publicKey,
    devices: stored.devices.map(validatePushDevice),
    ...(stored.privateKey === undefined
      ? {}
      : { privateKey: stored.privateKey }),
  };
}

/** Load and fully validate an existing registry without creating or changing it. */
export function readPushRegistry(path: string): Registry {
  const { version, publicKey, devices } = readStoredRegistry(path);
  return { version, publicKey, devices };
}

/**
 * Replace the registry file whole. The private key is written only as
 * `legacyKey`: an older file's copy kept until World's vault holds it.
 */
function writeRegistry(path: string, next: Registry, legacyKey?: string) {
  assertSafeDataPath(path);
  const temporary = join(dirname(path), `.web-push-${randomUUID()}.tmp`);
  try {
    publishDataFile(
      temporary,
      `${JSON.stringify({
        version: next.version,
        publicKey: next.publicKey,
        ...(legacyKey ? { privateKey: legacyKey } : {}),
        devices: next.devices,
      })}\n`,
    );
    assertSafeDataPath(path);
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** The private key an older release kept in `web-push.json`. */
function legacyPushKey(path: string): LegacySecret {
  return {
    read: () =>
      existsSync(path) ? readStoredRegistry(path).privateKey : undefined,
    remove() {
      if (!existsSync(path)) return;
      writeRegistry(path, readPushRegistry(path));
    },
  };
}

/**
 * World's vault as Web Push sees it: `push.vapid`, still read from an older
 * `web-push.json` until it is moved. `root` is World's data folder.
 */
export function pushVault(path: string, root = dirname(path)): Vault {
  return worldVault(root, { legacy: { "push.vapid": legacyPushKey(path) } });
}

/** The private key that signs pushes, checked against the registry's public key. */
export function readPushKey(vault: Vault, registry: Registry): string {
  const privateKey = vault.get("push.vapid");
  if (!privateKey)
    throw new Error("the Web Push private key is not in World's vault");
  assertKeyPair(privateKey, registry.publicKey);
  return privateKey;
}

/** Deliver one encrypted message without following redirects. */
export const sendPushRequest: typeof webpush.sendNotification = async (
  subscription,
  payload,
  settings,
) => {
  const details = webpush.generateRequestDetails(
    subscription,
    payload ?? undefined,
    settings,
  );
  const response = await fetch(details.endpoint, {
    method: details.method,
    headers: details.headers,
    body: Uint8Array.from(details.body),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel();
  if (!response.ok)
    throw Object.assign(new Error("Push provider rejected delivery"), {
      statusCode: response.status,
    });
  return { statusCode: response.status, body: "", headers: {} };
};

export function createWebPushService(
  options: {
    subject?: string;
    path?: string;
    send?: typeof webpush.sendNotification;
    warn?: (message: string) => void;
    /** True while the owner's focus session holds notifications. */
    held?: () => boolean;
    /** World's paths: the registry file, and the folder whose vault keeps the private key. */
    paths?: Pick<DataPaths, "root" | "webPush">;
  } = {},
) {
  const subject = options.subject ?? webPushSubject();
  const path = options.paths?.webPush ?? options.path ?? webPushPath();
  const send: typeof webpush.sendNotification = options.send ?? sendPushRequest;
  const warn = options.warn ?? (() => {});
  const held = options.held ?? (() => false);
  // ponytail: one process owns this file; use a transactional store for shared deployments.
  let registry: Registry | null = null;
  let privateKey = "";
  let stopped = false;
  const queue: Array<{
    device: Device;
    task: PushNotification;
    isCurrent: () => boolean;
  }> = [];
  let active = 0;

  function save(next: Registry) {
    // A stopped service no longer owns its data folder.
    if (stopped) throw new Error("World storage is closed");
    // Until the vault has taken the older file's private key (a locked
    // keychain or a busy vault leaves it there), that copy is the only one
    // that lasts: keep it, and the next start moves it in.
    const stored = existsSync(path) ? readStoredRegistry(path) : null;
    writeRegistry(
      path,
      next,
      stored?.publicKey === next.publicKey ? stored.privateKey : undefined,
    );
    registry = next;
  }

  if (subject) {
    try {
      assertValidPushSubject(subject);
      assertSafeDataPath(path);
      const vault = pushVault(path, options.paths?.root);
      if (!existsSync(path)) {
        // The vault keeps the private key before the file names its pair.
        const keys = webpush.generateVAPIDKeys();
        vault.set("push.vapid", keys.privateKey);
        publishDataFile(
          path,
          `${JSON.stringify({
            version: 1,
            publicKey: keys.publicKey,
            devices: [],
          })}\n`,
        );
      }
      // An older file's private key moves into the vault once.
      vault.migrate();
      const loaded = readPushRegistry(path);
      privateKey = readPushKey(vault, loaded);
      registry = loaded;
      chmodSync(path, 0o600);
    } catch {
      registry = null;
      privateKey = "";
      warn(
        "Web Push unavailable: check the VAPID subject, the private registry file and World's vault; existing data was preserved.",
      );
    }
  }

  function forget(device: Device) {
    if (stopped || !registry || !registry.devices.includes(device)) return;
    save({
      ...registry,
      devices: registry.devices.filter((entry) => entry !== device),
    });
  }

  /** Revoke every push device enrolled by one browser auth session. */
  function revokeSession(sessionToken: string) {
    if (sessionToken) revokeBinding(pushSessionBinding(sessionToken));
  }

  /** Revoke by the session's digest, when only that is kept (sign-in.ts). */
  function revokeBinding(sessionBinding: string) {
    if (!registry || !sessionBinding) return;
    // Entries without a session binding predate this protection. Drop those on
    // the first authenticated logout rather than allowing legacy delivery.
    const devices = registry.devices.filter(
      (device) =>
        device.sessionBinding !== undefined &&
        device.sessionBinding !== sessionBinding,
    );
    if (devices.length === registry.devices.length) return;
    save({ ...registry, devices });
  }

  async function deliver(item: (typeof queue)[number]) {
    const { device, task, isCurrent } = item;
    if (
      stopped ||
      !registry?.devices.includes(device) ||
      !isCurrent() ||
      // A focus that began while this waited holds it too.
      held() ||
      !device.preferences[notificationPreference(task)]
    )
      return;
    try {
      await send(device.subscription, JSON.stringify(taskPushPayload(task)), {
        TTL: 300,
        urgency: "high",
        timeout: 10_000,
        vapidDetails: {
          subject: subject!,
          publicKey: registry.publicKey,
          privateKey,
        },
      });
    } catch (error) {
      const status = (error as { statusCode?: number } | null)?.statusCode;
      if (status === 404 || status === 410) {
        try {
          forget(device);
        } catch {
          warn("Unable to persist expired Web Push subscription removal.");
        }
      } else
        warn(
          "Web Push delivery failed; check outbound connectivity and VAPID configuration.",
        );
    }
  }

  function drain() {
    while (!stopped && active < 4 && queue.length) {
      const item = queue.shift()!;
      active++;
      void deliver(item).finally(() => {
        active--;
        drain();
      });
    }
  }

  return {
    async handle(
      req: Request,
      sessionToken?: string | null,
    ): Promise<Response> {
      const headers = { "Cache-Control": "no-store" };
      if (req.method === "GET")
        return Response.json(
          {
            available: Boolean(registry),
            publicKey: registry?.publicKey ?? null,
          },
          { headers },
        );
      if (req.method !== "POST" && req.method !== "DELETE")
        return new Response("Method not allowed", { status: 405, headers });
      // A custom header and JSON require a same-origin request (no CORS grant).
      if (
        (req.headers.get("x-herdr-world-push") !== "1" &&
          req.headers.get("x-roamgate-push") !== "1") ||
        req.headers.get("sec-fetch-site") === "cross-site" ||
        req.headers.get("content-type")?.split(";")[0] !== "application/json"
      )
        return new Response("Forbidden", { status: 403, headers });
      if (!registry)
        return Response.json(
          { error: "Web Push is unavailable on this server" },
          { status: 503, headers },
        );
      let input: unknown;
      try {
        input = await readJsonBody(req, MAX_BODY_BYTES);
      } catch {
        return Response.json(
          { error: "Invalid push request" },
          { status: 400, headers },
        );
      }
      let device: Device | undefined;
      let endpoint: string;
      try {
        if (req.method === "POST") {
          device = validatePushDevice(input);
          // The browser cannot choose its session binding; persist only the
          // one-way value derived from the server-supplied auth token.
          delete device.sessionBinding;
          if (sessionToken)
            device.sessionBinding = pushSessionBinding(sessionToken);
          endpoint = device.subscription.endpoint;
        } else
          endpoint = validatePushEndpoint(
            (input as { endpoint?: unknown } | null)?.endpoint,
          );
      } catch {
        return Response.json(
          { error: "Invalid push subscription or preferences" },
          { status: 400, headers },
        );
      }
      const devices = registry.devices.filter(
        (entry) => entry.subscription.endpoint !== endpoint,
      );
      if (device) devices.push(device);
      if (devices.length > MAX_DEVICES)
        return Response.json(
          { error: "Push device limit reached" },
          { status: 409, headers },
        );
      try {
        save({ ...registry, devices });
      } catch {
        return Response.json(
          { error: "Unable to save push subscription" },
          { status: 500, headers },
        );
      }
      return Response.json({ ok: true }, { headers });
    },
    notify(task: PushNotification, isCurrent: () => boolean) {
      // Held, not queued: the focus recap lists what came in.
      if (!registry || stopped || held() || !isCurrent()) return;
      for (const device of registry.devices) {
        if (!device.preferences[notificationPreference(task)]) continue;
        if (queue.length >= 256) {
          warn("Web Push queue is full; notification dropped.");
          break;
        }
        queue.push({ device, task, isCurrent });
      }
      drain();
    },
    revokeSession,
    revokeBinding,
    stop() {
      stopped = true;
      queue.length = 0;
    },
  };
}
