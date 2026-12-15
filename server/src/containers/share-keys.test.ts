import { afterEach, describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOST_KEY, LOGIN_KEY, OTHER_LOGIN_KEY } from "../share/testing/keys";
import { keyFingerprint, parseHostKey, parseLoginKey } from "./public-keys";
import { PAIR_BOX, pairBoxPlainArgv } from "./share-container";
import {
  ADD_LOGIN_SCRIPT,
  addShareLogin,
  REMOVE_LOGIN_SCRIPT,
  removeShareLogin,
  SET_WORLD_LOGIN_SCRIPT,
  setWorldLogin,
  shareLoginWord,
  WORLD_LOGIN_WORD,
} from "./share-keys";

const UID = "s-0123456789abcdefghijklmnop";
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe("the keys of a login", () => {
  test("a key is kept without its comment, which often names a person's computer", () => {
    expect(parseLoginKey(`${LOGIN_KEY} dev-b@laptop.example.test\n`)).toBe(
      LOGIN_KEY,
    );
    expect(parseHostKey(`${HOST_KEY} root@demo\n`)).toBe(HOST_KEY);
  });

  test("anything but one plain public key is refused", () => {
    const body = LOGIN_KEY.split(" ")[1];
    for (const value of [
      "",
      null,
      `command="sh" ${LOGIN_KEY}`,
      `${LOGIN_KEY}\n${OTHER_LOGIN_KEY}`,
      `ssh-rsa ${body}`,
      // The body is another type's than the line says.
      `ecdsa-sha2-nistp256 ${body}`,
      "ssh-ed25519 AAAA",
      "-----BEGIN OPENSSH " + "PRIVATE KEY-----",
    ]) {
      expect([value, parseLoginKey(value)]).toEqual([value, null]);
      expect([value, parseHostKey(value)]).toEqual([value, null]);
    }
  });

  test("a fingerprint is what ssh-keygen prints", async () => {
    const root = mkdtempSync(join(tmpdir(), "hw-keys-"));
    roots.push(root);
    const file = join(root, "key.pub");
    writeFileSync(file, `${LOGIN_KEY}\n`);
    const printed = Bun.spawnSync([
      "ssh-keygen",
      "-lf",
      file,
    ]).stdout.toString();
    const [type, hash] = keyFingerprint(LOGIN_KEY).split(" ");
    expect(type).toBe("ssh-ed25519");
    expect(printed.split(" ")[1]).toBe(hash);
  });
});

describe("a login key in the container", () => {
  test("the key is standard input of a fixed command, never part of it", async () => {
    const asked: { argv: readonly string[]; input?: string }[] = [];
    const at = { engine: "docker", shareId: "demo" } as const;
    const run: Parameters<typeof addShareLogin>[0] = async (argv, options) => {
      asked.push({ argv, input: options.input });
      return { code: 0, stdout: "", stderr: "" };
    };
    expect(await addShareLogin(run, at, UID, LOGIN_KEY)).toBe(true);
    expect(await removeShareLogin(run, at, UID)).toBe(true);
    expect(asked.map(({ input }) => input)).toEqual([
      `${LOGIN_KEY} herdr-world-${UID}\n`,
      `herdr-world-${UID}\n`,
    ]);
    for (const { argv } of asked) {
      expect(argv.join(" ")).not.toContain(LOGIN_KEY.split(" ")[1]);
      // The container's root changes them: its account can't (D11).
      expect(argv.slice(0, 9)).toEqual([
        ...["docker", "exec", "-i", "-w", "/", "-u", "0"],
        "herdr-world-share-demo",
        PAIR_BOX.login,
      ]);
    }
    expect(
      await addShareLogin(
        async () => ({ code: 1, stdout: "", stderr: "" }),
        at,
        UID,
        LOGIN_KEY,
      ),
    ).toBe(false);
    expect(() => shareLoginWord("s-1; rm")).toThrow();
  });

  /** Runs the real script over a scratch key file, with `flock` a no-op. */
  function change(script: string, line: string, keys: string | null) {
    const root = mkdtempSync(join(tmpdir(), "hw-keys-"));
    roots.push(root);
    const file = join(root, "authorized_keys");
    if (keys !== null) writeFileSync(file, keys, { mode: 0o644 });
    writeFileSync(join(root, "flock"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const child = Bun.spawnSync(
      ["/bin/sh", "-c", script.replace(PAIR_BOX.loginKeys, file)],
      {
        stdin: Buffer.from(`${line}\n`),
        env: { PATH: `${root}:/usr/bin:/bin` },
      },
    );
    return {
      ok: child.exitCode === 0,
      keys: keys === null ? null : readFileSync(file, "utf8"),
      mode: keys === null ? null : statSync(file).mode & 0o777,
    };
  }
  const own = `${OTHER_LOGIN_KEY} owner\n`;
  const line = `${LOGIN_KEY} ${shareLoginWord(UID)}`;

  test("it is added once, and only its share's lines are taken out again", () => {
    expect(change(ADD_LOGIN_SCRIPT, line, own).keys).toBe(`${own}${line}\n`);
    expect(change(ADD_LOGIN_SCRIPT, line, `${own}${line}\n`).keys).toBe(
      `${own}${line}\n`,
    );
    const word = shareLoginWord(UID);
    const twice = `${own}${line}\n${OTHER_LOGIN_KEY} ${word}\n`;
    expect(change(REMOVE_LOGIN_SCRIPT, word, twice)).toEqual({
      ok: true,
      keys: own,
      // Root's file, which sshd reads as the account.
      mode: 0o644,
    });
    expect(change(REMOVE_LOGIN_SCRIPT, word, `${line}\n`)).toEqual({
      ok: true,
      keys: "",
      mode: 0o644,
    });
    const another = `${LOGIN_KEY} ${shareLoginWord(UID.replace("p", "q"))}\n`;
    expect(change(REMOVE_LOGIN_SCRIPT, word, another).keys).toBe(another);
  });

  test("World's own key replaces the one an earlier start of World made, and nothing else", () => {
    const earlier = `${OTHER_LOGIN_KEY} ${WORLD_LOGIN_WORD}`;
    const now = `${LOGIN_KEY} ${WORLD_LOGIN_WORD}`;
    expect(change(SET_WORLD_LOGIN_SCRIPT, now, `${own}${line}\n`)).toEqual({
      ok: true,
      keys: `${own}${line}\n${now}\n`,
      mode: 0o644,
    });
    expect(
      change(SET_WORLD_LOGIN_SCRIPT, now, `${own}${earlier}\n${line}\n`).keys,
    ).toBe(`${own}${line}\n${now}\n`);
    expect(change(SET_WORLD_LOGIN_SCRIPT, now, `${now}\n`).keys).toBe(
      `${now}\n`,
    );
    expect(change(SET_WORLD_LOGIN_SCRIPT, now, null).ok).toBe(false);
  });

  test("World's own key goes into that very container by its id", async () => {
    const calls: { argv: readonly string[]; input?: string }[] = [];
    expect(
      await setWorldLogin(
        async (argv, options) => {
          calls.push({
            argv,
            ...(options.input ? { input: options.input } : {}),
          });
          return { code: 0, stdout: "", stderr: "" };
        },
        { engine: "podman", shareId: "demo", containerId: "c0ffee" },
        LOGIN_KEY,
      ),
    ).toBe(true);
    expect(calls).toEqual([
      {
        argv: [
          "podman",
          "exec",
          "-i",
          "-w",
          "/",
          "-u",
          "0",
          "c0ffee",
          PAIR_BOX.login,
          ...pairBoxPlainArgv(["/bin/sh", "-c", SET_WORLD_LOGIN_SCRIPT]),
        ],
        input: `${LOGIN_KEY} ${WORLD_LOGIN_WORD}\n`,
      },
    ]);
  });

  test("without the container's key file, or without a key, nothing is written", () => {
    expect(change(ADD_LOGIN_SCRIPT, line, null).ok).toBe(false);
    expect(change(ADD_LOGIN_SCRIPT, "", own)).toMatchObject({
      ok: false,
      keys: own,
    });
  });
});
