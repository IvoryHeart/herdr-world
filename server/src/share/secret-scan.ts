/**
 * World's one recognizer for credentials in text (openspec share-world, D3):
 * the share container's run command refuses a setting that holds one, and
 * copy-in refuses an item that does. A finding names only the kind of secret,
 * never the matched text, so a refusal can be shown and recorded safely.
 */

type SecretRule = {
  /** What a person is told was found, for example "GitHub token". */
  kind: string;
  pattern: RegExp;
};

/** Each pattern needs a plausible length so ordinary words never match. */
const SECRET_RULES: readonly SecretRule[] = [
  { kind: "private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY/ },
  { kind: "API key (sk-)", pattern: /\bsk-[A-Za-z0-9_-]{20,}/ },
  {
    kind: "GitHub token",
    pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/,
  },
  { kind: "GitLab token", pattern: /\bglpat-[A-Za-z0-9_-]{20,}/ },
  { kind: "Slack token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { kind: "AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    kind: "JSON web token",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  },
];

/**
 * The kinds of secret a text holds, each once, in a fixed order.
 * @internal Tests read it; the scan reads content through `contentKindsIn`.
 */
export function secretKindsIn(text: string): string[] {
  return SECRET_RULES.filter(({ pattern }) => pattern.test(text)).map(
    ({ kind }) => kind,
  );
}

/** Whether a text holds anything the scan recognizes as a secret. */
export function looksLikeSecret(text: string): boolean {
  return SECRET_RULES.some(({ pattern }) => pattern.test(text));
}

/** Environment files; their example and template copies are fine. */
const ENV_FILE = /^\.env(?:\.(?!example$|sample$|template$)[A-Za-z0-9_.-]+)?$/;
/** Private SSH keys by their usual names; the `.pub` halves are fine. */
const SSH_KEY_FILE = /^id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?$/;

/**
 * The kind of secret a file holds by its name alone (an environment file or
 * a private SSH key), or null. Only the last path part is read.
 */
export function secretFileKind(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (ENV_FILE.test(name)) return "environment file";
  if (SSH_KEY_FILE.test(name)) return "private SSH key file";
  return null;
}

/**
 * What a finding says about a compressed archive: the recognizer reads bytes
 * as they are, so a secret inside a compressed stream can't be seen, and
 * World refuses the file rather than pass what it could not check. Images,
 * PDFs, fonts and other formats that hold plain bytes are scanned as bytes
 * and pass when nothing matches.
 */
export const OPAQUE_KIND = "compressed archive World can't look inside";

/** The first bytes of the archive formats whose contents are compressed (zip, gzip, bzip2, xz, 7-Zip, zstd). */
const ARCHIVE_MAGIC: readonly (readonly number[])[] = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
  [0x1f, 0x8b],
  [0x42, 0x5a, 0x68],
  [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00],
  [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
  [0x28, 0xb5, 0x2f, 0xfd],
];

/** Whether bytes start like a compressed archive. */
function isOpaqueArchive(bytes: Uint8Array): boolean {
  return ARCHIVE_MAGIC.some((magic) =>
    magic.every((byte, at) => bytes[at] === byte),
  );
}

/**
 * Every finding in some content, as the kinds to report: archives are named
 * as such; any other bytes (text or binary) are read through latin1, which
 * keeps every byte and leaves ASCII as it is, so a key inside a binary file
 * is still seen and a text file reads as before.
 */
export function contentKindsIn(bytes: Uint8Array): string[] {
  if (isOpaqueArchive(bytes)) return [OPAQUE_KIND];
  return secretKindsIn(Buffer.from(bytes).toString("latin1"));
}
