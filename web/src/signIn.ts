/**
 * Devices and sign-in (server/src/http/sign-in-http.ts): add a device with a
 * QR or six digits, see and remove signed-in devices, choose a password.
 * Read when a page opens; the browser keeps nothing.
 */

export type SignInDevice = {
  id: string;
  name: string;
  /** `earlier`: signed in before World kept a device list. */
  how: "computer" | "paired" | "password" | "key" | "pin" | "earlier";
  current: boolean;
  /** Milliseconds since the epoch, by World's clock. */
  added_at: number;
  seen_at: number;
};

/** One sign-in history entry; never a secret. */
export type SignInEvent = {
  at: number;
  event: "added" | "signed-out" | "refused" | "changed";
  device?: string;
  how?: SignInDevice["how"];
  reason: string;
  address?: string;
  count?: number;
};

export type SignInOverview = {
  /** `config`: set in the service configuration, so not changed here. */
  password: "none" | "chosen" | "config";
  devices: SignInDevice[];
  /** Newest first. */
  history: SignInEvent[];
};

export type Pairing = {
  id: string;
  code: string;
  expires_in: number;
  /** Where the other device can open World, best first. */
  addresses: { origin: string; link: string; qr: string[] }[];
  /** This computer's own address, for another browser on it. */
  local: string;
};

export type PairingState =
  | { state: "waiting"; expires_in: number; code_off: boolean }
  | { state: "used"; device: string }
  | { state: "expired" };

async function request<T>(
  path: string,
  method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/sign-in${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "x-herdr-world-sign-in": "1",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("Can't reach World. Try again.");
  }
  const reply = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok || !reply)
    throw new Error(reply?.error ?? "That did not work. Try again.");
  return reply;
}

const withId = (path: string, id: string) =>
  `${path}?id=${encodeURIComponent(id)}`;

export const signInClient = {
  overview: () => request<SignInOverview>(""),
  startPairing: () => request<Pairing>("/pair", "POST"),
  pairingState: (id: string) => request<PairingState>(withId("/pair", id)),
  cancelPairing: (id: string) => request(withId("/pair", id), "DELETE"),
  removeDevice: (id: string) => request(withId("/devices", id), "DELETE"),
  /** Every device but this browser. */
  signOutOthers: () => request(withId("/devices", "all"), "DELETE"),
  setPassword: (password: string) => request("/password", "PUT", { password }),
  removePassword: () => request("/password", "DELETE"),
};

export type SignInClient = typeof signInClient;

/**
 * Whether this page reaches World over the network rather than on this
 * computer: turning "Let devices on my network connect" off then cuts this
 * very page off, so the switch warns first.
 */
export function reachesOverNetwork(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return !(
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
  );
}

/**
 * Where a confirmed "Turn off" from a page that reaches World over the
 * network stands: "sent" until the page loses World (or World refuses),
 * "gone" while it is cut off, and back to "no" once it reaches World again.
 * A page that stays connected (one behind a proxy on this computer) stays
 * "sent" and simply shows the switch World publishes.
 */
export type TurnedOffHere = "no" | "sent" | "gone";

export function turnedOffHere(
  now: TurnedOffHere,
  connected: boolean,
): TurnedOffHere {
  if (now === "sent" && !connected) return "gone";
  if (now === "gone" && connected) return "no";
  return now;
}
