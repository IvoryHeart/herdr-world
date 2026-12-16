/**
 * What a person may ask of one shared container (openspec share-world): one
 * definition, checked by the share dialog before it asks and enforced by the
 * service (`server/src/containers/run-spec.ts`, `server/src/features/containers/`).
 */

/** Fixed bounds for the optional limits of one shared container. */
export const CONTAINER_LIMIT_BOUNDS = {
  memoryMb: { min: 512, max: 16_384, default: 2_048 },
  cpus: { min: 0.5, max: 8, default: 2 },
  pids: { min: 64, max: 2_048, default: 512 },
} as const;

/**
 * A shared container's outbound network, chosen when it starts and recorded
 * with its share (design D11): none by default, or the internet through
 * World, never this computer, its local network or its tailnet.
 */
export const SHARE_NETWORKS = ["none", "internet"] as const;
export type ShareNetwork = (typeof SHARE_NETWORKS)[number];

export const parseShareNetwork = (value: unknown): ShareNetwork | null =>
  SHARE_NETWORKS.find((network) => network === value) ?? null;

/** What each network setting is called, wherever it is shown. */
export const SHARE_NETWORK_WORDS: Record<ShareNetwork, string> = {
  none: "No network",
  internet: "Internet access",
};

/**
 * The container's own loopback port its programs reach the internet through
 * when the share has internet access: World's egress relay listens there.
 */
export const EGRESS_PROXY_PORT = 3128;

/** What having no network means inside, said where a person starts a container (design D11). */
const NO_NETWORK_NOTE =
  "Programs in the container have no network: not the internet, this computer or its local network. Installing packages and using a git remote don't work there; ask the person who shares it to copy in what you need. Only a run's model calls go out, and World makes them.";

/** What internet access means inside, said before it is chosen and before a share is accepted (design D11). */
const INTERNET_NOTE =
  "Programs in the container reach the internet only through World on the sharer's computer, as web connections (HTTPS, HTTP and git over HTTPS) to public addresses. World refuses this computer, its local network, its tailnet and every other private address, and the container still opens no port. Their traffic leaves from the sharer's internet address, and what they download is not scanned. git over SSH and programs that ignore the HTTPS_PROXY setting don't work.";

/** The note for a network setting. */
export const networkNote = (network: ShareNetwork): string =>
  network === "internet" ? INTERNET_NOTE : NO_NETWORK_NOTE;

/** What no engine setting caps: the workspace volume, where copied projects live. */
export const NO_DISK_LIMIT_NOTE =
  "The container's workspace has no size limit, so what is stored there can fill this computer's disk.";

/** A share id is a short lowercase slug, safe in a container and volume name. */
export const SHARE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** The most login keys one share takes. */
export const MAX_SHARE_LOGINS = 8;

/** One OpenSSH public key line: a key type, its base64 body, an optional comment. */
export const LOGIN_KEY =
  /^(ssh-ed25519|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) [A-Za-z0-9+/]{32,}={0,3}( [!-~][ -~]{0,99})?$/;

export const isLoginKey = (line: string): boolean => LOGIN_KEY.test(line);

/** The non-blank, trimmed lines of a keys box. */
export const loginKeyLines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
