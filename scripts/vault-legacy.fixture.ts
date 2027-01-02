/**
 * An older World data folder for trying the vault migration: the plain
 * `source-secrets.json` (a synthetic Jira token), `auth-token` (a fresh
 * recovery key), `session-secret.json` (the session signing key, matching
 * that recovery key) and `web-push.json` (a fresh Web Push key pair) that
 * World kept before its vault.
 *
 *   bun scripts/vault-legacy.fixture.ts <empty data folder>
 *
 * Commands of this release's CLI pointed at that folder
 * (`HERDR_WORLD_DATA_DIR`) only read those files, as on a folder an older
 * World still runs on: nothing is moved and no vault is made. Start a
 * preview with `HERDR_WORLD_DATA_DIR` set to that folder: on first start
 * World moves all four into its vault and removes them from the files. Sign
 * in with the printed recovery key; Settings → Integrations → Vault lists
 * them.
 *
 *   bun scripts/vault-legacy.fixture.ts --unreadable <empty data folder>
 *
 * A vault World can't open: a filled vault whose key file was moved aside to
 * `vault.key.right` (a restored folder without its key). World starts, keeps
 * the vault as it is and says so on the Vault page; moving
 * `vault.key.right` back to `vault.key` and restarting brings every secret
 * back.
 */
import { createHmac, generateKeyPairSync, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { worldVault } from "../server/src/vault/vault";

/** A synthetic value, never a real Jira token. */
export const FIXTURE_JIRA_TOKEN = "synthetic-jira-token-for-vault-migration";

/** A fresh Web Push (VAPID) key pair, base64url, as `web-push` makes them. */
function pushKeys(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const pub = publicKey.export({ format: "jwk" });
  const point = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(pub.x ?? "", "base64url"),
    Buffer.from(pub.y ?? "", "base64url"),
  ]);
  return {
    publicKey: point.toString("base64url"),
    privateKey: privateKey.export({ format: "jwk" }).d ?? "",
  };
}

export function writeLegacyVaultFixture(dir: string): {
  authToken: string;
  sessionSecret: string;
  pushPrivateKey: string;
} {
  if (existsSync(dir) && readdirSync(dir).length)
    throw new Error(`${dir} is not empty; use a new folder`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const authToken = randomBytes(32).toString("hex");
  writeFileSync(
    join(dir, "source-secrets.json"),
    `${JSON.stringify({ version: 2, secrets: { "jira.token": FIXTURE_JIRA_TOKEN } }, null, 2)}\n`,
    { mode: 0o600 },
  );
  writeFileSync(join(dir, "auth-token"), `${authToken}\n`, { mode: 0o600 });
  // Signed for the recovery key, so World keeps it (and its browsers).
  const sessionSecret = randomBytes(32).toString("hex");
  const credentialFingerprint = createHmac(
    "sha256",
    Buffer.from(sessionSecret, "hex"),
  )
    .update("herdr-world:session-credentials:v1\0")
    .update(JSON.stringify([authToken]))
    .digest("hex");
  writeFileSync(
    join(dir, "session-secret.json"),
    `${JSON.stringify({ version: 1, secret: sessionSecret, credentialFingerprint })}\n`,
    { mode: 0o600 },
  );
  const push = pushKeys();
  writeFileSync(
    join(dir, "web-push.json"),
    `${JSON.stringify({ version: 1, ...push, devices: [] })}\n`,
    { mode: 0o600 },
  );
  return { authToken, sessionSecret, pushPrivateKey: push.privateKey };
}

/**
 * Every file in `dir` with its bytes, mode and change times, to show that a
 * reader left the folder exactly as it was.
 */
export function folderSnapshot(dir: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(dir)
      .sort()
      .map((name) => {
        const path = join(dir, name);
        const stat = statSync(path);
        const bytes = stat.isFile() ? readFileSync(path, "hex") : "not a file";
        return [
          name,
          `${stat.mode.toString(8)} ${stat.mtimeMs} ${stat.ctimeMs} ${bytes}`,
        ];
      }),
  );
}

/** A filled vault (file key) whose key was moved aside to `vault.key.right`. */
export function writeUnreadableVaultFixture(dir: string): {
  authToken: string;
} {
  if (existsSync(dir) && readdirSync(dir).length)
    throw new Error(`${dir} is not empty; use a new folder`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const authToken = randomBytes(32).toString("hex");
  const vault = worldVault(dir, { keyStore: null, legacy: {} });
  vault.set("jira.token", FIXTURE_JIRA_TOKEN);
  vault.set("login.token", authToken);
  renameSync(join(dir, "vault.key"), join(dir, "vault.key.right"));
  return { authToken };
}

if (import.meta.main) {
  const unreadable = process.argv[2] === "--unreadable";
  const target = process.argv[unreadable ? 3 : 2];
  if (!target) {
    console.error(
      "Usage: bun scripts/vault-legacy.fixture.ts [--unreadable] <data folder>",
    );
    process.exit(2);
  }
  try {
    const dir = resolve(target);
    if (unreadable) {
      const { authToken } = writeUnreadableVaultFixture(dir);
      console.log(`Wrote a vault World can't open in ${dir}`);
      console.log(
        `Its key is in vault.key.right; with it back as vault.key, the recovery key is: ${authToken}`,
      );
      process.exit(0);
    }
    const { authToken } = writeLegacyVaultFixture(dir);
    console.log(`Wrote an older data folder in ${dir}`);
    console.log(`Recovery key (sign in with it): ${authToken}`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
