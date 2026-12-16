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
 * @internal Tests read it; the scan reads names through `pathFindings`.
 */
export function secretFileKind(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (ENV_FILE.test(name)) return "environment file";
  if (SSH_KEY_FILE.test(name)) return "private SSH key file";
  return null;
}

/**
 * What a person reads for a path that itself looks like a secret: findings,
 * previews and history name the file this way instead of by its path.
 */
const SECRET_PATH = "a path whose name looks like a secret";

/** A path as findings show it: itself, or a stand-in when it holds a secret. */
export function shownPath(path: string): string {
  return looksLikeSecret(path) ? SECRET_PATH : path;
}

/**
 * The findings about a path's own text, each as "path: kind": a secret file
 * by its name (`secretFileKind`), and a secret written into the path itself
 * (shown with a stand-in, never the path).
 */
export function pathFindings(path: string): string[] {
  const findings: string[] = [];
  const shown = shownPath(path);
  const kind = secretFileKind(path);
  if (kind) findings.push(`${shown}: ${kind}`);
  for (const found of secretKindsIn(path))
    findings.push(`${shown}: ${found} in its name`);
  return findings;
}

/**
 * What a finding says about an archive or container format (the policy of
 * openspec share-world D3, review R2-A6). The recognizer reads bytes as they
 * are stored, so:
 *
 * - Text, and every binary file that is not one of the formats below, is read
 *   as raw bytes and passes when nothing matches. That covers what the file
 *   stores literally (a key pasted into an image's metadata, a token in a
 *   compiled file); it does not decompress streams inside media formats
 *   (PNG image data, PDF streams, fonts), which hold pixels and glyphs rather
 *   than files.
 * - A file in an archive or container format, whose entries are other files
 *   that may be compressed, is refused, never passed: World does not unpack
 *   archives, so it can't say what is inside.
 */
export const OPAQUE_KIND = "compressed archive World can't look inside";

/**
 * The first bytes of the archive and container formats World refuses: zip
 * (also jar, apk, docx and the other zip-based formats), gzip, bzip2, xz,
 * lzma, 7-Zip, zstd, RAR 4 and 5, cabinet, lz4, lzip, Unix compress, xar
 * and squashfs.
 */
const ARCHIVE_MAGIC: readonly (readonly number[])[] = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
  [0x50, 0x4b, 0x07, 0x08],
  [0x1f, 0x8b],
  [0x42, 0x5a, 0x68],
  [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00],
  [0x5d, 0x00, 0x00],
  [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
  [0x28, 0xb5, 0x2f, 0xfd],
  [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07],
  [0x4d, 0x53, 0x43, 0x46],
  [0x04, 0x22, 0x4d, 0x18],
  [0x4c, 0x5a, 0x49, 0x50],
  [0x1f, 0x9d],
  [0x78, 0x61, 0x72, 0x21],
  [0x68, 0x73, 0x71, 0x73],
];

/** A Debian package: an `ar` archive whose first member is `debian-binary` (its others are compressed). */
const DEB_MAGIC = "!<arch>\ndebian-binary";

/** Whether bytes start like an archive or container format World refuses. */
function isOpaqueArchive(bytes: Uint8Array): boolean {
  if (
    ARCHIVE_MAGIC.some((magic) => magic.every((byte, at) => bytes[at] === byte))
  )
    return true;
  return (
    Buffer.from(bytes.subarray(0, DEB_MAGIC.length)).toString("latin1") ===
    DEB_MAGIC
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
