/**
 * This World's own SSH login (openspec share-world, D11 and D14). Every
 * `ssh` World runs to a share container logs in with one ed25519 key that
 * World makes the first time one is needed and holds in its own process: it
 * is never written to disk, never leaves World and ends when World stops,
 * so each start of World makes a new one. World's own agent (`agent.ts`)
 * signs with it on a socket in a private runtime folder, and the route
 * options name that agent and that key alone, so the person's own agent
 * (`SSH_AUTH_SOCK`) and key files are never offered to a share container.
 *
 * Only the public half travels: the sharer's World writes it into its own
 * container's login keys before each connection, and the recipient's World
 * gives it to the sharer's World with the share's `login_key` command.
 */
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import {
  chmodSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { plainWord } from "../../herdr-core/share-route";
import {
  SSH_RUNTIME_DIRECTORY_ROOT,
  SSH_RUNTIME_OWNER_FILE,
} from "../../terminal/ssh-master";
import {
  type AgentKey,
  ed25519Blob,
  type RunningAgent,
  serveAgent,
} from "./agent";

export type WorldKeys = {
  /** This World's own SSH public key line (ed25519), made on first use; never stored on disk. */
  publicKey(): Promise<string>;
  /** The ssh-agent socket that holds the private key, for World's own ssh commands. */
  agentSocket(): Promise<string>;
  stop(): Promise<void>;
};

/** @internal The file name of World's public key beside a route's known-hosts file. */
export const WORLD_KEY_FILE = "world_key.pub";

const AGENT_SOCKET = "agent.sock";

/**
 * A new private folder for the agent's socket: one of World's SSH runtime
 * folders, so a World that crashed has it swept at the next start.
 */
function runtimeFolder(): string {
  const folder = mkdtempSync(
    join(SSH_RUNTIME_DIRECTORY_ROOT, "herdr-world-ssh-"),
  );
  try {
    chmodSync(folder, 0o700);
    const info = statSync(folder);
    if (!info.isDirectory() || (info.mode & 0o077) !== 0)
      throw new Error("World's SSH agent needs a private folder");
    writeFileSync(join(folder, SSH_RUNTIME_OWNER_FILE), `${process.pid}\n`, {
      mode: 0o600,
    });
    return folder;
  } catch (error) {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
}

/** @internal An ed25519 key held in memory: its agent form and public line. */
export function newWorldKey(): AgentKey & { line: string } {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "jwk" }).x;
  if (!raw) throw new Error("World could not make its SSH key");
  const blob = ed25519Blob(Buffer.from(raw, "base64url"));
  return {
    blob,
    privateKey: privateKey as KeyObject,
    line: `ssh-ed25519 ${blob.toString("base64")}`,
  };
}

const STOPPED = "World is stopping; its SSH key is gone.";

export function createWorldKeys(
  ports: {
    /** A new private (0700) folder for the agent's socket. */
    makeFolder?: () => string;
    platform?: NodeJS.Platform;
  } = {},
): WorldKeys {
  const makeFolder = ports.makeFolder ?? runtimeFolder;
  let key: ReturnType<typeof newWorldKey> | null = null;
  let running: Promise<{ folder: string; agent: RunningAgent }> | null = null;
  let stopped = false;

  const ownKey = () => {
    if (stopped) throw new Error(STOPPED);
    key ??= newWorldKey();
    return key;
  };

  async function startAgent() {
    if ((ports.platform ?? process.platform) === "win32")
      throw new Error("World's own SSH agent needs a Unix socket.");
    const held = ownKey();
    const folder = makeFolder();
    try {
      const agent = await serveAgent(join(folder, AGENT_SOCKET), held);
      return { folder, agent };
    } catch (error) {
      rmSync(folder, { recursive: true, force: true });
      throw error;
    }
  }

  return {
    publicKey: async () => ownKey().line,
    async agentSocket() {
      if (stopped) throw new Error(STOPPED);
      if (!running) {
        running = startAgent();
        running.catch(() => {
          running = null;
        });
      }
      return join((await running).folder, AGENT_SOCKET);
    },
    async stop() {
      stopped = true;
      key = null;
      const was = running;
      running = null;
      const open = await was?.catch(() => null);
      if (!open) return;
      await open.agent.close();
      rmSync(open.folder, { recursive: true, force: true });
    },
  };
}

/**
 * The SSH options that make World's own agent and key the only identity a
 * share container is offered: `IdentityAgent` replaces `SSH_AUTH_SOCK`, and
 * `IdentityFile` names World's public key (written into `folder`, the
 * route's own private folder) with `IdentitiesOnly`, so neither another key
 * in an agent nor the person's default key files are tried.
 */
export async function worldLoginOptions(
  keys: WorldKeys,
  folder: string,
): Promise<string[]> {
  const [line, socket] = await Promise.all([
    keys.publicKey(),
    keys.agentSocket(),
  ]);
  const file = plainWord(join(folder, WORLD_KEY_FILE));
  writeFileSync(file, `${line}\n`, { mode: 0o600 });
  return [
    `IdentityAgent=${plainWord(socket)}`,
    `IdentityFile=${file}`,
    "IdentitiesOnly=yes",
    "PreferredAuthentications=publickey",
  ];
}
