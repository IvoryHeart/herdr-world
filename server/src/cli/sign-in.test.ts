import { afterEach, describe, expect, test } from "bun:test";
import { type AddressInfo, createServer } from "node:net";
import { createSignIns } from "../http/sign-in";
import { createSignInHttp } from "../http/sign-in-http";
import { memorySignInStorage } from "../http/sign-in-store";
import type { Scheduler } from "../service/clock";
import type { CliContext } from "./command";
import {
  browserCommand,
  opensWorld,
  runOpenWorld,
  runPair,
  START_NOTICE_MS,
  START_WAIT_MS,
} from "./sign-in";

// The CLI against the real sign-in endpoint on a loopback port of its own.

const servers: { stop(force?: boolean): unknown }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

function world(addresses: string[] = [], host = "127.0.0.1") {
  const signIns = createSignIns({
    clock: { now: () => 1_900_000_000_000 },
    storage: memorySignInStorage(),
    secretId: "cli-test",
  });
  const http = createSignInHttp({
    config: { host, generatedAuthToken: "synthetic-key" },
    signIns,
    network: {
      // An explicit host replaces the switch, as in network-listeners.
      offered: host === "127.0.0.1",
      addresses: () => addresses,
      set: () => addresses,
    },
    renew: () => [],
  });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (req, server) =>
      http.cli(req, server.requestIP(req), server.port!, () => true),
  });
  servers.push(server);
  return {
    signIns,
    url: `http://127.0.0.1:${server.port}`,
    // The address the browser gets, as `herdr-world url` prints it.
    local: `http://localhost:${server.port}`,
  };
}

function cli(url: string, env: Record<string, string> = {}) {
  const out: string[] = [];
  const context = {
    version: "0.0.0-test",
    runtime: {
      platform: "linux",
      arch: "x64",
      homeDir: "/home/example",
      execPath: "/usr/bin/bun",
      argv: [],
      env: { HERDR_WORLD_URL: url, HERDR_WORLD_TOKEN: "synthetic", ...env },
    },
    runCommand: () => 0,
    captureCommand: () => "",
    log: (line: string) => out.push(line),
    error: (line: string) => out.push(line),
  } as unknown as CliContext;
  return { context, out };
}

const codeIn = (out: string[]) =>
  /(\d{3}) (\d{3})/.exec(out.join("\n"))!.slice(1).join("");

/**
 * Runs each 1-second wait between checks at once, first doing `between`.
 * Longer timers (the start notice and the start deadline) never fire.
 */
function instantScheduler(between: () => void = () => {}): Scheduler {
  return {
    schedule(callback, delayMs) {
      let cancelled = false;
      if (delayMs <= 1_000)
        queueMicrotask(() => {
          if (cancelled) return;
          between();
          callback();
        });
      return {
        cancel() {
          cancelled = true;
        },
      };
    },
  };
}

/** Virtual time: timers fire only when the test moves time on. */
function manualScheduler() {
  let now = 0;
  const timers: { due: number; callback: () => void; done: boolean }[] = [];
  const onSchedule: (() => void)[] = [];
  const scheduler: Scheduler = {
    schedule(callback, delayMs) {
      const timer = { due: now + delayMs, callback, done: false };
      timers.push(timer);
      for (const wake of onSchedule.splice(0)) wake();
      return {
        cancel() {
          timer.done = true;
        },
      };
    },
  };
  return {
    scheduler,
    /** Resolves when the code under test schedules its next timer. */
    nextSchedule: () =>
      new Promise<void>((resolve) => {
        onSchedule.push(resolve);
      }),
    advance(ms: number) {
      now += ms;
      const due = timers
        .filter((timer) => !timer.done && timer.due <= now)
        .sort((a, b) => a.due - b.due);
      for (const timer of due) {
        if (timer.done) continue;
        timer.done = true;
        timer.callback();
      }
    },
    elapsed: () => now,
  };
}

describe("herdr-world open", () => {
  test("opens a one-time link in this computer's browser", async () => {
    const { signIns, url, local } = world();
    const { context, out } = cli(url, { DISPLAY: ":0" });
    const launched: string[][] = [];
    const code = await runOpenWorld([], context, {
      launch: async (command) => {
        launched.push(command);
        return true;
      },
    });
    expect(code).toBe(0);
    expect(out).toEqual(["World is open in your browser."]);
    const [opener, link] = launched[0]!;
    expect(opener).toBe("xdg-open");
    expect(link).toStartWith(`${local}/login#k=`);
    // The browser spends it once.
    const secret = link!.split("#k=")[1];
    expect(signIns.redeemLink(secret, "x")).toBe("computer");
    expect(signIns.redeemLink(secret, "x")).toBeNull();
  });

  test("prints the link when no browser opens", async () => {
    const { url, local } = world();
    const { context, out } = cli(url, { DISPLAY: ":0" });
    await runOpenWorld([], context, { launch: async () => false });
    expect(out.join("\n")).toContain(`${local}/login#k=`);
    expect(out.join("\n")).toContain("It works once, for 2 minutes.");
  });

  test("over SSH it prints an address and six digits instead", async () => {
    const { signIns, url } = world(["192.0.2.20"]);
    const { context, out } = cli(url, { SSH_CONNECTION: "x", DISPLAY: ":0" });
    let launched = false;
    await runOpenWorld([], context, {
      launch: async () => (launched = true),
    });
    expect(launched).toBe(false);
    expect(out.join("\n")).toContain("open  http://192.0.2.20:");
    // The network address may be out of reach: the forward is always there.
    expect(out.join("\n")).toContain("Can't open it?");
    expect(out.join("\n")).toContain("ssh -L");
    expect(signIns.redeemCode(codeIn(out), "Phone")).toBe("paired");
  });

  test("with no screen but no SSH, it offers no port forward", async () => {
    const { url } = world(["192.0.2.20"]);
    const { context, out } = cli(url);
    await runOpenWorld([], context);
    expect(out.join("\n")).toContain("open  http://192.0.2.20:");
    expect(out.join("\n")).not.toContain("ssh -L");
  });

  test("with no address to offer, it explains the port forward", async () => {
    const { url } = world();
    const { context, out } = cli(url);
    await runOpenWorld([], context);
    expect(out.join("\n")).toContain("ssh -L");
    expect(codeIn(out)).toMatch(/^\d{6}$/);
  });

  test("--print prints the link and opens nothing", async () => {
    const { url, local } = world();
    const { context, out } = cli(url, { DISPLAY: ":0" });
    await runOpenWorld(["--print"], context, {
      launch: async () => {
        throw new Error("no browser expected");
      },
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toStartWith(`${local}/login#k=`);
  });

  /** A port kept bound for the whole test, closing every connection unanswered. */
  async function refusingPort(): Promise<{ url: string; close(): void }> {
    const refusing = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) =>
      refusing.listen(0, "127.0.0.1", resolve),
    );
    const { port } = refusing.address() as AddressInfo;
    return {
      url: `http://127.0.0.1:${port}`,
      close: () => refusing.close(),
    };
  }

  test("a stopped World is waited for 30 seconds, then gets a plain way out", async () => {
    const refusing = await refusingPort();
    try {
      const { context, out } = cli(refusing.url, { DISPLAY: ":0" });
      const time = manualScheduler();
      let failure: unknown;
      const run = runOpenWorld(["--print"], context, {
        scheduler: time.scheduler,
      }).catch((error) => {
        failure = error;
      });
      // Each refused check is followed by a 1-second wait.
      while (!failure && time.elapsed() < START_WAIT_MS) {
        await time.nextSchedule();
        time.advance(1_000);
      }
      await run;
      expect(String(failure)).toContain("World isn't running");
      expect(time.elapsed()).toBe(START_WAIT_MS);
      expect(out).toEqual(["Starting World…"]);
    } finally {
      refusing.close();
    }
  });

  test("a World that accepts but never answers is given up on at 30 seconds, request time included", async () => {
    // Takes connections and keeps them open without a word.
    const held: import("node:net").Socket[] = [];
    let accepted!: () => void;
    const firstConnection = new Promise<void>((resolve) => {
      accepted = resolve;
    });
    const silent = createServer((socket) => {
      held.push(socket);
      accepted();
    });
    await new Promise<void>((resolve) =>
      silent.listen(0, "127.0.0.1", resolve),
    );
    const { port } = silent.address() as AddressInfo;
    try {
      const { context, out } = cli(`http://127.0.0.1:${port}`, {
        DISPLAY: ":0",
      });
      const time = manualScheduler();
      const run = runOpenWorld(["--print"], context, {
        scheduler: time.scheduler,
      });
      await firstConnection;
      // Not silent while it waits.
      time.advance(START_NOTICE_MS);
      expect(out).toEqual(["Starting World…"]);
      // The deadline cancels the request still in flight.
      time.advance(START_WAIT_MS - START_NOTICE_MS);
      await expect(run).rejects.toThrow("World isn't running");
      expect(held).toHaveLength(1);
      expect(out).toEqual(["Starting World…"]);
    } finally {
      for (const socket of held) socket.destroy();
      silent.close();
    }
  });

  test("a World still starting is waited for, not reported as stopped", async () => {
    const refusing = await refusingPort();
    const { url, local } = world();
    try {
      const { context, out } = cli(refusing.url, { DISPLAY: ":0" });
      const time = manualScheduler();
      const run = runOpenWorld(["--print"], context, {
        scheduler: time.scheduler,
      });
      // World answers on its own port after a few seconds.
      for (let check = 0; check < 3; check++) {
        await time.nextSchedule();
        time.advance(1_000);
      }
      context.runtime.env.HERDR_WORLD_URL = url;
      expect(await run).toBe(0);
      expect(out[0]).toBe("Starting World…");
      expect(out[1]).toStartWith(`${local}/login#k=`);
    } finally {
      refusing.close();
    }
  });

  test("a World with no CLI key yet is still starting", async () => {
    const { url } = world();
    const { context, out } = cli(url, { DISPLAY: ":0" });
    delete context.runtime.env.HERDR_WORLD_TOKEN;
    context.runtime.env.XDG_CONFIG_HOME = "/nonexistent/herdr-world-test";
    context.runtime.env.HERDR_WORLD_DATA_DIR = "/nonexistent/herdr-world-test";
    let waits = 0;
    const scheduler = instantScheduler(() => {
      if (++waits === 2) context.runtime.env.HERDR_WORLD_TOKEN = "synthetic";
    });
    expect(await runOpenWorld(["--print"], context, { scheduler })).toBe(0);
    expect(out[0]).toBe("Starting World…");
  });

  test("only element-free arguments mean sign in", () => {
    expect(opensWorld([])).toBe(true);
    expect(opensWorld(["--print"])).toBe(true);
    expect(opensWorld(["agent", "x"])).toBe(false);
    const linux = { runtime: { platform: "linux", env: {} } } as never;
    expect(browserCommand(linux, "x")).toBeNull();
  });
});

describe("herdr-world pair", () => {
  test("shows a QR and a code, then reports the device that used it", async () => {
    const { signIns, url } = world(["192.0.2.20"]);
    const { context, out } = cli(url);
    const code = await runPair([], context, {
      scheduler: instantScheduler(() =>
        signIns.redeemCode(codeIn(out), "Safari on iPhone"),
      ),
    });
    expect(code).toBe(0);
    const text = out.join("\n");
    expect(text).toContain("Scan this with your phone's camera:");
    expect(text).toContain("Or open http://192.0.2.20:");
    expect(out.at(-1)).toBe("Signed in: Safari on iPhone.");
  });

  test("--address uses a name the other device can reach", async () => {
    const { signIns, url } = world();
    const { context, out } = cli(url);
    await runPair(["--address", "world.example"], context, {
      scheduler: instantScheduler(() => signIns.redeemCode(codeIn(out), "x")),
    });
    expect(out.join("\n")).toContain("Or open http://world.example:");
  });

  test("an expired code ends with a failure", async () => {
    const { signIns, url } = world(["192.0.2.20"]);
    const { context, out } = cli(url);
    const code = await runPair([], context, {
      scheduler: instantScheduler(() => signIns.startPairing()),
    });
    expect(code).toBe(1);
    expect(out.at(-1)).toContain("expired");
  });

  test("with nothing to reach, it points at the network switch", async () => {
    const { url } = world();
    const { context, out } = cli(url);
    expect(await runPair([], context)).toBe(0);
    expect(out.join("\n")).toContain("Let devices on my network connect");
  });

  test("with an explicit host and nothing to reach, it explains the host setting", async () => {
    const { url } = world([], "::1");
    const { context, out } = cli(url);
    expect(await runPair([], context)).toBe(0);
    const said = out.join("\n");
    expect(said).toContain("World listens only on ::1");
    expect(said).toContain("--host 0.0.0.0");
    expect(said).not.toContain("Let devices on my network connect");
  });
});
