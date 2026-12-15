/**
 * The direct-connection library's status, as World publishes it in
 * `world.snapshot` as `share_net` (openspec share-world, D18): whether this
 * computer can make direct connections, and whether iroh's native library is
 * installed and checked. Every view and `herdr-world share-net status` show
 * this one value. It holds no secret: the state, one plain sentence, the
 * pinned version and, for someone who installs the file themselves, where it
 * comes from and where World looks for it.
 */

/** The iroh release World pins; its files are in server/src/share/net/pins.ts. */
export const DIRECT_NET_VERSION = "1.2.0";

export const DIRECT_NET_STATES = [
  "unsupported",
  "missing",
  "installing",
  "ready",
  "failed",
] as const;

export type DirectNetState = (typeof DIRECT_NET_STATES)[number];

/** How to install the file by hand: the pinned tarball, its member and where it goes. */
export type DirectNetManual = {
  /** The npm tarball, over HTTPS. */
  url: string;
  /** The one file inside the tarball's `package/` folder. */
  file: string;
  /** The SHA-256 the file must have; any other file is refused. */
  sha256: string;
  /** Where World looks for it. */
  path: string;
};

export type PublishedDirectNet = {
  state: DirectNetState;
  /** One plain sentence. */
  detail: string;
  version: string;
  /** Absent when this computer has no build of the library. */
  manual?: DirectNetManual;
};

/** The status as the CLI prints it, on one line: its sentence says the state. */
export const directNetLine = (net: PublishedDirectNet) =>
  `Direct connections (iroh ${net.version}, ${net.state}): ${net.detail}`;

const text = (value: unknown, limit: number) =>
  typeof value === "string" && value.length > 0 && value.length <= limit
    ? value
    : null;

function parseManual(value: unknown): DirectNetManual | null {
  if (!value || typeof value !== "object") return null;
  const [url, file, sha256, path] = ["url", "file", "sha256", "path"].map(
    (name) => text(Reflect.get(value, name), 4096),
  );
  if (!url?.startsWith("https://") || !file || !path) return null;
  if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  return { url, file, sha256, path };
}

/** The published status, or null when the value is not one. */
export function parseDirectNet(value: unknown): PublishedDirectNet | null {
  if (!value || typeof value !== "object") return null;
  const state: unknown = Reflect.get(value, "state");
  const detail = text(Reflect.get(value, "detail"), 400);
  const version = text(Reflect.get(value, "version"), 32);
  if (
    !DIRECT_NET_STATES.includes(state as DirectNetState) ||
    !detail ||
    !version
  )
    return null;
  const said: unknown = Reflect.get(value, "manual");
  const manual = said === undefined ? null : parseManual(said);
  if (said !== undefined && !manual) return null;
  return {
    state: state as DirectNetState,
    detail,
    version,
    ...(manual ? { manual } : {}),
  };
}
