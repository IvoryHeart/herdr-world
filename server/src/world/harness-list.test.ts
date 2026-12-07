import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  type HostHarness,
  harnessStatusText,
  parseWorldHarnesses,
  type WorldHostHarnesses,
} from "../../../shared/hostHarnesses";
import { shHost } from "../agent/harness-host.fixture";
import { runWorldCommand } from "../cli/world";
import type { CoreHost } from "../herdr-core/host";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { createConnectionReplyPublisher } from "../connections/protocol";
import type { BridgeRpcContext, ConnectionRpcContext } from "../rpc/context";
import { handleCoreRpc } from "../rpc/core";
import { handleLauncherRpc } from "../rpc/launcher";
import { hostHarnessReader } from "./harness-watch";

/*
 * One harness list (shared/harnessRegistry.ts): World publishes each host's
 * harnesses — the registry's and every kind its runtime reports — and every
 * surface lists the same ones with the same answer: the published snapshot
 * the browser views parse, the CLI, and each runtime's New agent catalog.
 * Oh My Pi is a registry harness this Herdr's manifests omit; Cline is a
 * kind only herdr-core recognises.
 */

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0))
    fs.rmSync(home, { recursive: true, force: true });
});

function home() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-list-"));
  homes.push(dir);
  return dir;
}

/** A program on the synthetic host's PATH. */
function install(sh: ReturnType<typeof shHost>, dir: string, name: string) {
  const file = path.join(dir, ".host-bin", name);
  fs.writeFileSync(file, "#!/bin/sh\nexit 0\n");
  fs.chmodSync(file, 0o755);
  return sh;
}

/** The published row for one harness, as World publishes it. */
const row = (rows: readonly HostHarness[] | null, kind: string) =>
  rows?.find((each) => each.harness === kind);

/** What the browser views read: the published host, parsed. */
function browserRows(id: string, generation: number, rows: HostHarness[]) {
  const published: WorldHostHarnesses[] = [
    { connection_id: id, generation, read_at: 1, harnesses: rows },
  ];
  return parseWorldHarnesses(JSON.parse(JSON.stringify(published)))![0]!
    .harnesses;
}

/** The human `herdr-world harnesses` output for these published hosts. */
async function cli(hosts: WorldHostHarnesses[]) {
  const out: string[] = [];
  await runWorldCommand(
    "harnesses",
    [],
    {
      version: "0",
      runtime: { env: {} },
      log: (line: string) => out.push(line),
      error: () => {},
    } as never,
    async () => ({ ok: true, result: { hosts } }),
    true,
  );
  return out.join("\n");
}

/** World's harness watch for one host: its read, taken again now. */
const watchOf =
  (id: string, generation: number, rows: HostHarness[]): (() => unknown) =>
  () => ({
    claimed: () => {},
    fresh: async (asked: string) =>
      asked === id ? { generation, harnesses: rows } : null,
  });

test("a Herdr TUI host: a registry harness its manifests omit is published and offered by New agent", async () => {
  const dir = home();
  const sh = install(shHost(dir), dir, "omp");
  // The readiness probe runs under the host's own `sh`.
  fs.symlinkSync("/bin/sh", path.join(dir, ".host-bin", "sh"));
  const lease = {
    generation: 4,
    isCurrent: () => true,
    runtime: {
      sshHost: () => "example-host",
      remotePlatform: "linux",
      runProcessWithCodeTimeout: sh.run,
      tui: {
        // This Herdr's manifests know only Claude and Codex.
        call: async (method: string) =>
          method === "server.agent_manifests"
            ? { manifests: [{ agent: "claude" }, { agent: "codex" }] }
            : { integrations: [] },
      },
    },
  };
  const rows = await hostHarnessReader({
    world: "w1",
    tui: { has: (id) => id === "host-a", readyRuntimeLease: () => lease },
  })({ connection_id: "host-a", generation: 4 });
  // World publishes it, installed.
  expect(row(rows, "omp")?.readiness?.installed).toBe(true);
  expect(row(rows, "omp")?.state).toBe("ready");
  // The browser views read the same row.
  expect(row(browserRows("host-a", 4, rows!), "omp")?.state).toBe("ready");
  // The CLI prints it among the installed ones.
  expect(
    await cli([
      { connection_id: "host-a", generation: 4, read_at: 1, harnesses: rows! },
    ]),
  ).toContain("  Oh My Pi (Installed · sign-in not checked): skills none");
  // New agent on that connection lists World's harnesses and readiness.
  const messages: Record<string, unknown>[] = [];
  const publisher = createConnectionReplyPublisher({
    connectionId: "host-a",
    generation: 4,
    requestId: "catalog",
    isCurrent: () => true,
    send: (payload) => {
      messages.push(JSON.parse(payload));
      return true;
    },
  });
  await handleLauncherRpc({
    method: "launcher.catalog",
    id: "catalog",
    params: {},
    connectionId: "host-a",
    services: {
      clock: { now: () => 9 },
      hostHarnesses: watchOf("host-a", 4, rows!),
    },
    requestIsCurrent: () => true,
    route: {
      scope: "connection",
      connectionId: "host-a",
      generation: 4,
      isCurrent: () => true,
    },
    connection: {
      sshHost: () => "example-host",
      remotePlatform: "linux",
      runProcessWithCodeTimeout: async () => {
        throw new Error("New agent never probes on its own");
      },
      ...herdrRuntimeFixture({ call: lease.runtime.tui.call }),
    },
    sendReply: publisher.send,
    sendError: (_context: string, error: Error) => {
      throw error;
    },
  } as unknown as ConnectionRpcContext);
  const catalog = messages[0]!.result as {
    kinds: string[];
    readiness: { kind: string; installed: boolean | null }[];
  };
  expect(catalog.kinds).toEqual(rows!.map((each) => each.harness));
  expect(catalog.kinds).toContain("omp");
  expect(catalog.readiness.find((each) => each.kind === "omp")?.installed).toBe(
    true,
  );
});

test("a herdr-core host: a kind only core recognises is probed, published and offered by New agent", async () => {
  const dir = home();
  const sh = shHost(dir);
  const probed: string[] = [];
  // Core's shell on its host: Cline and Pi are installed, nothing else.
  const coreHost: CoreHost = {
    windows: false,
    destination: "example-host",
    run: async (script: string) => {
      const kinds = [...script.matchAll(/@@kind ([a-z0-9-]+)/g)].map(
        (match) => match[1]!,
      );
      probed.push(...kinds);
      return {
        code: 0,
        stdout: kinds
          .map((kind) =>
            ["cline", "pi"].includes(kind)
              ? `@@kind ${kind}\n@@found\n@@end\n`
              : `@@kind ${kind}\n@@missing\n@@end\n`,
          )
          .join(""),
      };
    },
  } as unknown as CoreHost;
  const lease = {
    generation: 2,
    isCurrent: () => true,
    runtime: { hostFiles: sh.coreFiles.hostFiles },
  };
  const rows = await hostHarnessReader({
    world: "w1",
    tui: { has: () => false, readyRuntimeLease: () => null } as never,
    core: () =>
      ({
        manager: {
          has: (id: string) => id === "core-a",
          readyRuntimeLease: () => lease,
        },
        host: () => coreHost,
      }) as never,
  })({ connection_id: "core-a", generation: 2 });
  // World probes it, and publishes it installed.
  expect(probed).toContain("cline");
  expect(row(rows, "cline")?.readiness?.installed).toBe(true);
  expect(row(rows, "cline")?.state).toBe("ready");
  // Every registry harness is listed too, the absent ones not installed.
  expect(row(rows, "omp")?.state).toBe("not-installed");
  expect(row(browserRows("core-a", 2, rows!), "cline")?.state).toBe("ready");
  expect(
    await cli([
      { connection_id: "core-a", generation: 2, read_at: 1, harnesses: rows! },
    ]),
  ).toContain("  Cline (Installed · sign-in not checked): skills none");
  // New agent on that core connection lists World's harnesses and readiness.
  const replies: Record<string, unknown>[] = [];
  const errors: string[] = [];
  await handleCoreRpc({
    id: "1",
    method: "world.core.catalog",
    params: { connection_id: "core-a", connection_generation: 2 },
    sendReply: (message: Record<string, unknown>) => {
      replies.push(message);
      return true;
    },
    sendError: (_context: string, error: unknown) => {
      errors.push(String(error));
    },
    services: {
      clock: { now: () => 9 },
      coreControl: {
        manager: {
          has: (id: string) => id === "core-a",
          readyRuntimeLease: () => lease,
        },
        host: () => coreHost,
      },
      hostHarnesses: watchOf("core-a", 2, rows!),
    },
  } as unknown as BridgeRpcContext);
  expect(errors).toEqual([]);
  const catalog = replies[0]!.result as {
    kinds: string[];
    readiness: { kind: string; installed: boolean | null }[];
  };
  expect(catalog.kinds).toEqual(rows!.map((each) => each.harness));
  expect(
    catalog.readiness.find((each) => each.kind === "cline")?.installed,
  ).toBe(true);
});

test("the CLI says Not installed only for a harness World found missing; an unchecked one is Not checked yet", async () => {
  const hostRow = (harness: string, state: HostHarness["state"]) =>
    ({
      harness,
      readiness: null,
      state,
      supports: undefined,
      skills: [],
      servers: [],
    }) as unknown as HostHarness;
  const rows = [
    hostRow("claude", "ready"),
    hostRow("zephyr", "unknown"),
    hostRow("kimi", "not-installed"),
  ];
  const text = await cli([
    { connection_id: "host-a", generation: 1, read_at: 1, harnesses: rows },
  ]);
  expect(text).toContain("  Not installed: Kimi Code");
  expect(text).toContain("  Not checked yet: Zephyr");
  expect(text).not.toMatch(/Not installed: .*Zephyr/);
  // The same words every view uses for that row.
  expect(harnessStatusText(rows[1]!)).toBe("Not checked yet");
});
