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

/** The kinds of secret a text holds, each once, in a fixed order. */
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
