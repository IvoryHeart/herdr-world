import type { ServerWebSocket } from "bun";

/**
 * What a page's browser says it is, from its User-Agent, in a few plain
 * words ("Android phone, Chrome"; "Mac, Safari"), so World can say which
 * of the owner's devices did something (the bin's actor). It names the kind
 * of device and browser only: no version, model or address.
 */
export function browserDevice(userAgent: string | null | undefined): string {
  const agent = userAgent ?? "";
  const device = /iPhone|iPod/.test(agent)
    ? "iPhone"
    : /iPad/.test(agent)
      ? "iPad"
      : /Android/.test(agent)
        ? /Mobile/.test(agent)
          ? "Android phone"
          : "Android tablet"
        : /CrOS/.test(agent)
          ? "Chromebook"
          : /Macintosh|Mac OS X/.test(agent)
            ? "Mac"
            : /Windows/.test(agent)
              ? "Windows"
              : /Linux/.test(agent)
                ? "Linux"
                : null;
  const browser = /Edg(e|A|iOS)?\//.test(agent)
    ? "Edge"
    : /Firefox\/|FxiOS\//.test(agent)
      ? "Firefox"
      : /Chrome\/|CriOS\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : null;
  if (device && browser) return `${device}, ${browser}`;
  return device ?? browser ?? "A browser";
}

/** The page's number in this service run ("c7"; listener.ts records it). */
export function browserClientOf(ws: ServerWebSocket<unknown>): string {
  const client = (ws?.data as { client?: unknown } | undefined)?.client;
  return typeof client === "string" && client ? client : "unknown";
}

/** The device a page's socket was opened from (listener.ts records it). */
export function browserDeviceOf(ws: ServerWebSocket<unknown>): string {
  const device = (ws?.data as { device?: unknown } | undefined)?.device;
  return typeof device === "string" && device ? device : "A browser";
}
