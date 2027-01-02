import { afterEach, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hostRevealScript, IDE_PAGE_ENV, parseHostLines } from "./host";
import { systemHostRun } from "./hosts";

/**
 * Open in Code (#1942) on the host: the reveal script finds the one
 * extension host a Code page's workbench runs (it carries the page's mark),
 * the IPC socket it listens on, and runs the server's own `code` CLI there
 * with the file as an argument. The stand-in has VS Code's shape: a process
 * started as `<node> …/out/bootstrap-fork.js --type=extensionHost` that
 * listens on `vscode-ipc-*.sock`, beside an `out/server-cli.js` that records
 * how it was called. It runs under the local `sh`, as an SSH host would.
 */
const LINUX = existsSync("/proc/self/environ") && existsSync("/proc/net/unix");
const WORLD = "world-aaaaaaaaaaaaaaaa";
const ID = "server-bbbbbbbbbbbbbbbb";

const dirs: string[] = [];
const children: { kill(): void }[] = [];
afterEach(() => {
  for (const child of children.splice(0)) child.kill();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

async function until(done: () => boolean, what: string) {
  const deadline = Date.now() + 10_000;
  while (!done()) {
    if (Date.now() > deadline) throw new Error(`timed out: ${what}`);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function setup() {
  const top = mkdtempSync(join(tmpdir(), "hw-ide-reveal-"));
  dirs.push(top);
  const root = join(top, "ide");
  const nonce = randomBytes(16).toString("base64url");
  mkdirSync(join(root, ID), { recursive: true, mode: 0o700 });
  writeFileSync(
    join(root, ID, "record"),
    `world=${WORLD}\nprovider=vscode\nfolder=${top}\nconnection=box\nstarted=x\nnonce=${nonce}\n`,
  );
  const out = join(top, "server", "out");
  mkdirSync(out, { recursive: true });
  const calls = join(top, "calls");
  writeFileSync(
    join(out, "bootstrap-fork.js"),
    `require("node:net").createServer(() => {}).listen(process.env.STAND_IN_SOCKET);\nsetInterval(() => {}, 1 << 30);\n`,
  );
  writeFileSync(
    join(out, "server-cli.js"),
    `require("node:fs").appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args: process.argv.slice(2), hook: process.env.VSCODE_IPC_HOOK_CLI }) + "\\n");\n`,
  );
  const run = systemHostRun({ PATH: "/usr/bin:/bin", HOME: top });
  const reveal = (stdin: string, worldId = WORLD) =>
    run({ kind: "local" }, hostRevealScript({ path: root }, ID, worldId), {
      stdin,
      timeoutMs: 20_000,
    }).then((result) => ({
      code: result.code,
      ...parseHostLines(result.stdout),
    }));
  let hosts = 0;
  /** An extension host of this server, for the page marked `page`. */
  const extensionHost = async (page: string, marked = nonce) => {
    const socket = join(top, `vscode-ipc-${hosts++}.sock`);
    const child = Bun.spawn(
      [
        process.execPath,
        join(out, "bootstrap-fork.js"),
        "--type=extensionHost",
      ],
      {
        env: {
          PATH: "/usr/bin:/bin",
          HERDR_WORLD_IDE: marked,
          [IDE_PAGE_ENV]: page,
          STAND_IN_SOCKET: socket,
        },
        stdout: "ignore",
        stderr: "ignore",
      },
    );
    children.push(child);
    await until(() => existsSync(socket), "the extension host listens");
    return { socket, child };
  };
  const called = () =>
    existsSync(calls)
      ? readFileSync(calls, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as { args: string[]; hook: string })
      : [];
  return { top, reveal, extensionHost, called };
}

const PAGE = "page-cccccccccccccccc";
const OTHER = "page-dddddddddddddddd";

test.if(LINUX)(
  "a file opens at its line in the one window the page shows, through that window's own socket",
  async () => {
    const h = setup();
    const mine = await h.extensionHost(PAGE);
    await h.extensionHost(OTHER);
    // A path with shell syntax in it reaches the CLI as one argument.
    const file = join(h.top, "src", "it's $(here) `x`.ts");
    const result = await h.reveal(`${PAGE}\n${file}\n12\n`);
    expect(result.values.get("reveal")).toBe("ok");
    expect(h.called()).toEqual([
      {
        args: ["code", "0", "0", "code", "-r", "-g", `${file}:12`],
        hook: mine.socket,
      },
    ]);
    // Without a line the path goes as it is, never read for a `:N`.
    const colon = join(h.top, "notes:3");
    expect((await h.reveal(`${PAGE}\n${colon}\n\n`)).values.get("reveal")).toBe(
      "ok",
    );
    expect(h.called()[1]).toEqual({
      args: ["code", "0", "0", "code", "-r", colon],
      hook: mine.socket,
    });
  },
  30_000,
);

test.if(LINUX)(
  "no window for the page yet, two for it, or another server's: World opens nothing",
  async () => {
    const h = setup();
    const file = join(h.top, "a.ts");
    // Still starting: none carries the mark yet.
    expect((await h.reveal(`${PAGE}\n${file}\n1\n`)).values.get("reveal")).toBe(
      "none",
    );
    // Another World server's extension host with this page's mark.
    await h.extensionHost(PAGE, randomBytes(16).toString("base64url"));
    expect((await h.reveal(`${PAGE}\n${file}\n1\n`)).values.get("reveal")).toBe(
      "none",
    );
    // Two windows with one mark (a reload whose old window is closing).
    await h.extensionHost(PAGE);
    await h.extensionHost(PAGE);
    expect((await h.reveal(`${PAGE}\n${file}\n1\n`)).values.get("reveal")).toBe(
      "many",
    );
    expect(h.called()).toEqual([]);
  },
  30_000,
);

test.if(LINUX)(
  "a malformed page mark, a relative path, another World's server or no server at all open nothing",
  async () => {
    const h = setup();
    await h.extensionHost(PAGE);
    expect(
      (await h.reveal(`page; rm -rf ~\n${h.top}/a.ts\n1\n`)).values.get(
        "reveal",
      ),
    ).toBe("none");
    expect(
      (await h.reveal(`${PAGE}\nsrc/a.ts\n1\n`)).values.get("reveal"),
    ).toBe("failed");
    expect((await h.reveal(`${PAGE}\n/a.ts\n1x\n`)).values.get("reveal")).toBe(
      "failed",
    );
    expect(
      (
        await h.reveal(`${PAGE}\n/a.ts\n1\n`, "world-eeeeeeeeeeeeeeee")
      ).values.get("reveal"),
    ).toBe("foreign");
    rmSync(join(h.top, "ide", ID), { recursive: true });
    expect((await h.reveal(`${PAGE}\n/a.ts\n1\n`)).values.get("reveal")).toBe(
      "gone",
    );
    expect(h.called()).toEqual([]);
  },
  30_000,
);
