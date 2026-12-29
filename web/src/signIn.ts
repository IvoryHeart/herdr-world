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

export type SignInNetwork = {
  /** The switch shows: World was started by hand, on this computer only. */
  offered: boolean;
  on: boolean;
  /** Network addresses World answers on now. */
  addresses: string[];
};

export type SignInOverview = {
  /** `config`: set in the service configuration, so not changed here. */
  password: "none" | "chosen" | "config";
  devices: SignInDevice[];
  /** Newest first. */
  history: SignInEvent[];
  network: SignInNetwork;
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
  setNetwork: (on: boolean) =>
    request<{ network: SignInNetwork }>("/network", "PUT", { on }),
  setPassword: (password: string) => request("/password", "PUT", { password }),
  removePassword: () => request("/password", "DELETE"),
};

export type SignInClient = typeof signInClient;
