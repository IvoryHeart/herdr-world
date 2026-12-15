import { afterEach, describe, expect, test } from "bun:test";
import { createPublicKey, verify } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isLoginKey } from "../../../../shared/containerShare";
import { parseLoginKey } from "../../containers/public-keys";
import { answer, sshString } from "./agent";
import {
  createWorldKeys,
  newWorldKey,
  WORLD_KEY_FILE,
  type WorldKeys,
  worldLoginOptions,
} from "./world-keys";

/** Runs a program without blocking: World's agent answers in this process. */
async function run(
  argv: string[],
  env: Record<string, string>,
  stdin?: string,
): Promise<{ code: number; stdout: string }> {
  const child = Bun.spawn(argv, {
    env,
    stdin: stdin === undefined ? "ignore" : Buffer.from(stdin),
    stdout: "pipe",
    stderr: "ignore",
  });
  const stdout = await new Response(child.stdout).text();
  return { code: await child.exited, stdout };
}

const roots: string[] = [];
const running: WorldKeys[] = [];
afterEach(async () => {
  for (const keys of running.splice(0)) await keys.stop();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

/** A scratch private folder; never the person's own runtime or ~/.ssh. */
function folder(): string {
  const root = mkdtempSync(join(tmpdir(), "hw-keys-"));
  chmodSync(root, 0o700);
  roots.push(root);
  return root;
}

function keysIn(made: string[] = []): WorldKeys {
  const keys = createWorldKeys({
    makeFolder: () => {
      const made_ = folder();
      made.push(made_);
      return made_;
    },
  });
  running.push(keys);
  return keys;
}

/** One request to an agent socket and its whole answer. */
function ask(socket: string, message: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const client = connect(socket);
    let got = Buffer.alloc(0);
    client.on("data", (chunk: Buffer) => {
      got = Buffer.concat([got, chunk]);
      if (got.length >= 4 && got.length >= 4 + got.readUInt32BE(0)) {
        client.end();
        resolve(got.subarray(4));
      }
    });
    client.on("close", () => resolve(got));
    client.on("error", reject);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(message.length);
    client.write(Buffer.concat([length, message]));
  });
}

describe("World's own key", () => {
  test("is one ed25519 public key line, the same until World stops", async () => {
    const keys = keysIn();
    const line = await keys.publicKey();
    expect(isLoginKey(line)).toBe(true);
    expect(parseLoginKey(line)).toBe(line);
    expect(line.startsWith("ssh-ed25519 ")).toBe(true);
    expect(await keys.publicKey()).toBe(line);
    // Another start of World is another key.
    expect(await keysIn().publicKey()).not.toBe(line);
  });

  test("its agent lives in a private folder that stop removes, with nothing secret on disk", async () => {
    const made: string[] = [];
    const keys = keysIn(made);
    const socket = await keys.agentSocket();
    expect(await keys.agentSocket()).toBe(socket);
    expect(made).toHaveLength(1);
    const [where = ""] = made;
    expect(socket).toBe(join(where, "agent.sock"));
    expect(statSync(socket).isSocket()).toBe(true);
    expect(statSync(where).mode & 0o077).toBe(0);
    await keys.stop();
    expect(existsSync(where)).toBe(false);
    await expect(keys.agentSocket()).rejects.toThrow("SSH key is gone");
    await expect(keys.publicKey()).rejects.toThrow("SSH key is gone");
  });

  test("the route options name World's agent and key alone", async () => {
    const keys = keysIn();
    const at = folder();
    const options = await worldLoginOptions(keys, at);
    const file = join(at, WORLD_KEY_FILE);
    expect(options).toEqual([
      `IdentityAgent=${await keys.agentSocket()}`,
      `IdentityFile=${file}`,
      "IdentitiesOnly=yes",
      "PreferredAuthentications=publickey",
    ]);
    expect(readFileSync(file, "utf8")).toBe(`${await keys.publicKey()}\n`);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    await expect(worldLoginOptions(keys, "/tmp/a dir")).rejects.toThrow(
      "plain words",
    );
  });
});

describe("World's agent", () => {
  const key = newWorldKey();
  const type = (message: Buffer) => message[4];

  test("lists its one key and signs with it", () => {
    const listed = answer(key, Buffer.from([11]));
    expect(type(listed)).toBe(12);
    expect(listed.readUInt32BE(5)).toBe(1);
    expect(listed.subarray(9, 13).readUInt32BE(0)).toBe(key.blob.length);
    const data = Buffer.from("synthetic session data");
    const signed = answer(
      key,
      Buffer.concat([
        Buffer.from([13]),
        sshString(key.blob),
        sshString(data),
        Buffer.alloc(4),
      ]),
    );
    expect(type(signed)).toBe(14);
    // string(string "ssh-ed25519", string signature)
    const signature = signed.subarray(5 + 4 + 4 + 11 + 4);
    expect(signature).toHaveLength(64);
    const raw = key.blob.subarray(4 + 11 + 4);
    const publicKey = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: raw.toString("base64url") },
      format: "jwk",
    });
    expect(verify(null, data, publicKey, signature)).toBe(true);
  });

  test("refuses every other request: another key, adding, removing, locking, extensions", () => {
    const other = newWorldKey();
    const failure = Buffer.from([0, 0, 0, 1, 5]);
    expect(
      answer(
        key,
        Buffer.concat([
          Buffer.from([13]),
          sshString(other.blob),
          sshString("x"),
          Buffer.alloc(4),
        ]),
      ),
    ).toEqual(failure);
    expect(answer(key, Buffer.from([13, 0, 0]))).toEqual(failure);
    for (const request of [17, 18, 19, 22, 23, 25, 27])
      expect(answer(key, Buffer.from([request]))).toEqual(failure);
  });

  test("answers over its socket and closes on a message too long", async () => {
    const keys = keysIn();
    const socket = await keys.agentSocket();
    const listed = await ask(socket, Buffer.from([11]));
    expect(listed[0]).toBe(12);
    const huge = await new Promise<Buffer>((resolve) => {
      const client = connect(socket);
      let got = Buffer.alloc(0);
      client.on("data", (chunk: Buffer) => {
        got = Buffer.concat([got, chunk]);
      });
      client.on("close", () => resolve(got));
      const length = Buffer.alloc(4);
      length.writeUInt32BE(1024 * 1024);
      client.write(length);
    });
    expect(huge).toHaveLength(0);
  });

  // A native sanity check: OpenSSH itself reads the key from World's agent
  // and signs with it, with the person's own agent and config kept out.
  test.skipIf(!Bun.which("ssh-keygen") || !Bun.which("ssh-add"))(
    "OpenSSH signs with World's key through World's agent",
    async () => {
      const keys = keysIn();
      const socket = await keys.agentSocket();
      const home = folder();
      const env = { PATH: "/usr/bin:/bin", HOME: home, SSH_AUTH_SOCK: socket };
      const listed = await run(["ssh-add", "-L"], env);
      expect(listed.stdout.trim()).toBe(
        `${await keys.publicKey()} herdr-world`,
      );
      const pub = join(home, "world.pub");
      const data = join(home, "data");
      writeFileSync(pub, `${await keys.publicKey()}\n`);
      writeFileSync(data, "synthetic");
      const signed = await run(
        ["ssh-keygen", "-Y", "sign", "-f", pub, "-n", "file", data],
        env,
      );
      expect(signed.code).toBe(0);
      const checked = await run(
        [
          "ssh-keygen",
          "-Y",
          "check-novalidate",
          "-n",
          "file",
          "-s",
          `${data}.sig`,
        ],
        env,
        "synthetic",
      );
      expect(checked.code).toBe(0);
    },
  );
});
