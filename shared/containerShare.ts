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
 * What a shared container's open network lets its programs reach, said where
 * a person starts one (design D11). World puts nothing in the way: each engine
 * routes a container's traffic out through this computer.
 */
export const OPEN_NETWORK_NOTE =
  "Programs in the container can reach the internet and, depending on the engine, services on this computer (those that listen only on it included), its local network and its tailnet; World does not block them.";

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
