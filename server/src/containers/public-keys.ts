/**
 * The two public keys of a share container's login (openspec share-world,
 * D14) as World keeps and shows them: parsed strictly, without a comment.
 * Only code the storage worker may load is used here.
 */
import { createHash } from "node:crypto";
import { isLoginKey } from "../../../shared/containerShare";

/** One OpenSSH ed25519 public key line, as the image's `pair-box-login` makes it. */
const HOST_KEY = /^(ssh-ed25519 [A-Za-z0-9+/]+={0,3})(?: [^\r\n]*)?\r?\n?$/;

/**
 * `type body` without its comment, when the body is the key its type names.
 * A comment often holds a person's account and computer, so none is kept.
 */
function bareKey(line: string): string | null {
  const [type = "", body = ""] = line.split(" ");
  const blob = Buffer.from(body, "base64");
  const length = blob.length >= 4 ? blob.readUInt32BE(0) : 0;
  return blob.subarray(4, 4 + length).toString("latin1") === type
    ? `${type} ${body}`
    : null;
}

/** A person's public login key without its comment, or null when it is not one. */
export const parseLoginKey = (value: unknown): string | null =>
  typeof value === "string" && isLoginKey(value.trim())
    ? bareKey(value.trim())
    : null;

/** A container's host key without its comment, or null when it is not one. */
export function parseHostKey(value: unknown): string | null {
  const key = typeof value === "string" ? HOST_KEY.exec(value)?.[1] : undefined;
  return key ? bareKey(key) : null;
}

/** A key as people compare it: what `ssh-keygen -lf` prints. */
export function keyFingerprint(key: string): string {
  const [type = "", body = ""] = key.split(" ");
  const digest = createHash("sha256").update(Buffer.from(body, "base64"));
  return `${type} SHA256:${digest.digest("base64").replace(/=+$/, "")}`;
}
