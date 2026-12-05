self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function validNotificationTarget(target) {
  if (!target || typeof target !== "object" || Array.isArray(target))
    return false;
  if (target.type === "ranger_task") {
    const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
    return (
      typeof target.taskId === "string" &&
      uuid.test(target.taskId) &&
      typeof target.runId === "string" &&
      uuid.test(target.runId)
    );
  }
  return (
    !("type" in target) &&
    typeof target.connectionId === "string" &&
    target.connectionId &&
    Number.isSafeInteger(target.runtimeGeneration) &&
    target.runtimeGeneration >= 0 &&
    typeof target.workspaceId === "string" &&
    target.workspaceId &&
    typeof target.paneId === "string" &&
    target.paneId
  );
}

// Any fresh playing or muted page silences push. Track each page separately,
// so a suspended tab cannot override another tab that owns the sound.
const chimePolicies = new Map();

// Sounds off on this device must hold with no fresh page too: a closed or
// throttled tab stops its heartbeat, and push would sound again (#1737).
// Pages report it in every policy; the worker keeps the last word.
const CHIME_CACHE = "herdr-world-chimes";
const CHIME_MUTED_URL = "/__herdr-world/chimes-muted";
let chimesMuted;
let chimeMuteWrites = Promise.resolve();
function rememberChimesMuted(muted) {
  chimesMuted = muted;
  // Writes land in the order pages sent them, so storage keeps the last word.
  chimeMuteWrites = chimeMuteWrites.then(async () => {
    try {
      const cache = await self.caches?.open(CHIME_CACHE);
      if (!cache) return;
      if (muted) await cache.put(CHIME_MUTED_URL, new self.Response("muted"));
      else await cache.delete(CHIME_MUTED_URL);
    } catch {
      /* Storage may be unavailable; the worker remembers until it stops. */
    }
  });
  return chimeMuteWrites;
}
async function chimesMutedOnDevice() {
  if (chimesMuted !== undefined) return chimesMuted;
  let stored = false;
  try {
    const cache = await self.caches?.open(CHIME_CACHE);
    stored = Boolean(await cache?.match(CHIME_MUTED_URL));
  } catch {
    /* Unreadable storage: the OS sound stands in for chimes. */
  }
  // A policy that arrived while storage was read is newer: keep it.
  chimesMuted ??= stored;
  return chimesMuted;
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (
    (data?.type === "herdr-world:chimes-active" ||
      (data?.type === "herdr-world:chime-policy" &&
        ["playing", "muted", "fallback"].includes(data.mode))) &&
    Number.isFinite(data.until) &&
    data.until <= Date.now() + 60_000
  ) {
    const key = event.source?.id ?? "legacy";
    chimePolicies.set(key, {
      until: data.until,
      silent: data.mode !== "fallback",
    });
    if (data.type === "herdr-world:chime-policy") {
      const remembered = rememberChimesMuted(data.mode === "muted");
      event.waitUntil?.(remembered);
    }
  }
});

async function pushIsSilent() {
  const now = Date.now();
  for (const [key, policy] of chimePolicies)
    if (policy.until <= now) chimePolicies.delete(key);
  return (
    [...chimePolicies.values()].some((policy) => policy.silent) ||
    (await chimesMutedOnDevice())
  );
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let message;
      try {
        message = event.data?.json();
      } catch {
        /* Show a visible fallback for invalid payloads. */
      }
      const target = message?.target;
      const valid = validNotificationTarget(target);
      await self.registration.showNotification(
        typeof message?.title === "string"
          ? message.title
          : "Herdr World agent update",
        {
          body:
            typeof message?.body === "string"
              ? message.body
              : "Open Herdr World to check your agents.",
          tag:
            typeof message?.tag === "string" ? message.tag : "herdr-world-task",
          silent: await pushIsSilent(),
          data: {
            type: "herdr-world:task-notification-activate",
            target: valid ? target : null,
          },
        },
      );
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data;
  if (data?.type !== "herdr-world:task-notification-activate") return;
  // Pane-less notifications (e.g. observer alerts) only focus or open the app.
  const target = data.target ?? null;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const appWindows = windows.filter((client) => {
        const url = new URL(client.url);
        return (
          url.origin === self.location.origin &&
          (url.pathname === "/" || url.pathname === "/index.html")
        );
      });
      appWindows.sort((a, b) => Number(b.focused) - Number(a.focused));
      for (const client of appWindows) {
        try {
          await client.focus().catch(() => {});
          if (target) client.postMessage(data);
          return;
        } catch {
          // A window can close between discovery and activation.
        }
      }
      const url = new URL("/", self.location.origin);
      if (target)
        url.hash =
          "herdr-world-task=" + encodeURIComponent(JSON.stringify(target));
      await self.clients.openWindow(url.href);
    })(),
  );
});
