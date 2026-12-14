/**
 * The whole way into a shared container with this computer's own OpenSSH: a
 * real `ssh`, through Dev B's relay, both Worlds and Dev A's listener, to a
 * real `sshd -i` (openspec share-world, task 3.1). It runs as this account
 * with throwaway keys, an agent and a config in a scratch folder; nothing in
 * the account's own SSH folder is read or written. Run it with
 * `bun run test --live server/src/share/login/two-worlds.live.test.ts`.
 */
import { afterEach, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { LIVE } from "../../../../scripts/test-isolation";
import { acceptedPair, stopPairs } from "./testing/pair";

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  await stopPairs();
  for (const each of cleanup.splice(0).reverse()) await each();
});

const SSHD = "/usr/sbin/sshd";
const tools = ["ssh", "ssh-keygen", "ssh-agent", "ssh-add"].every((tool) =>
  Bun.which(tool),
);

/**
 * A scratch sshd for this account over stdin and stdout, as the pair-box
 * image runs it, and an agent holding one throwaway key. Nothing of the
 * account's own SSH folder is read: the client is told both its key and its
 * config.
 */
async function scratchSsh() {
  const root = mkdtempSync(join(tmpdir(), "hw-ssh-"));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  chmodSync(root, 0o700);
  const key = async (name: string) => {
    const file = join(root, name);
    await Bun.$`ssh-keygen -q -t ed25519 -N "" -C "" -f ${file}`.quiet();
    return { file, line: (await Bun.file(`${file}.pub`).text()).trim() };
  };
  const [host, login, other] = [
    await key("host"),
    await key("login"),
    await key("other"),
  ];
  const logins = join(root, "authorized_keys");
  writeFileSync(logins, `${login.line}\n`, { mode: 0o600 });
  const log = join(root, "sshd.log");
  const config = join(root, "sshd_config");
  writeFileSync(
    config,
    [
      `HostKey ${host.file}`,
      `AuthorizedKeysFile ${logins}`,
      "StrictModes no",
      "UsePAM no",
      "PasswordAuthentication no",
      "KbdInteractiveAuthentication no",
      "AllowTcpForwarding no",
      "",
    ].join("\n"),
  );
  const agentSocket = join(root, "agent");
  const agent = Bun.spawn(["ssh-agent", "-D", "-a", agentSocket], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "ignore",
  });
  cleanup.push(async () => {
    agent.kill();
    await agent.exited;
  });
  // It prints where it listens once it does.
  await agent.stdout.getReader().read();
  const env = { PATH: "/usr/bin:/bin", HOME: root, SSH_AUTH_SOCK: agentSocket };
  await Bun.$`ssh-add -q ${login.file}`.env(env).quiet();
  return {
    host,
    login,
    other,
    env,
    log: () => readFileSync(log, "utf8"),
    argv: [SSHD, "-i", "-E", log, "-f", config],
  };
}

/** Runs one command in "the container" as Dev B's World would. */
async function overSsh(
  options: readonly string[],
  env: Record<string, string>,
  command: string,
) {
  const child = Bun.spawn(
    [
      "ssh",
      // The container's account is `box`; this scratch sshd's is this one.
      "-o",
      `User=${userInfo().username}`,
      "-o",
      "IdentityFile=none",
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=yes",
      ...options,
      "container.invalid",
      command,
    ],
    { env, stdin: "ignore", stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, code };
}

const live = process.env[LIVE] === "1" && existsSync(SSHD) && tools;
/**
 * Apple's sshd opens an audit session for a login, which only root may, so
 * as this account it stops right after it let the key in. Its log says so,
 * and the command itself runs only elsewhere.
 */
const RUNS_COMMANDS = process.platform !== "darwin";

(live ? test : test.skip)(
  "this computer's own ssh logs in to a real sshd through both Worlds, and trusts only the pinned host key",
  async () => {
    const ssh = await scratchSsh();
    const pair = await acceptedPair({
      login: ssh.argv,
      hostKey: ssh.host.line,
      loginKey: ssh.login.line,
    });
    const { command } = await pair.b.sharing.routes.open(pair.uid);
    const good = await overSsh(command, ssh.env, "printf hello; exit 3");
    await Promise.all(pair.started.map(({ gone }) => gone));
    expect(ssh.log()).toContain("Accepted publickey");
    if (RUNS_COMMANDS) expect(good).toMatchObject({ stdout: "hello", code: 3 });

    // A key the container doesn't know is refused by OpenSSH itself.
    await Bun.$`ssh-add -q -D`.env(ssh.env).quiet();
    await Bun.$`ssh-add -q ${ssh.other.file}`.env(ssh.env).quiet();
    const stranger = await overSsh(command, ssh.env, "printf hello");
    expect(stranger).toMatchObject({ stdout: "", code: 255 });
    expect(stranger.stderr).toContain("Permission denied");

    // Another computer answers with another host key: nothing is sent to it.
    const wrong = await acceptedPair({
      login: ssh.argv,
      hostKey: ssh.other.line,
      loginKey: ssh.login.line,
    });
    const route = await wrong.b.sharing.routes.open(wrong.uid);
    const refused = await overSsh(route.command, ssh.env, "printf hello");
    expect(refused.code).toBe(255);
    expect(refused.stdout).toBe("");
    expect(refused.stderr).toContain("Host key verification failed");
    await Promise.all(wrong.started.map(({ gone }) => gone));
  },
);
