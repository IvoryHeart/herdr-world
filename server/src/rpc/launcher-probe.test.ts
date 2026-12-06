import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { expect, test } from "bun:test";
import {
  createConnectionReplyPublisher,
  CONNECTION_CHANGED_DURING_REQUEST,
} from "../connections/protocol";
import type { ConnectionRpcContext } from "./context";
import { handleLauncherRpc } from "./launcher";
import { probeLauncher } from "./launcher-probe";

function fixture() {
  let current = true;
  let host = "probe.example";
  let hostReads = 0;
  const messages: Record<string, unknown>[] = [];
  const calls: string[] = [];
  const publisher = createConnectionReplyPublisher({
    connectionId: "host-a",
    generation: 7,
    requestId: "probe",
    isCurrent: () => current,
    send: (payload) => {
      messages.push(JSON.parse(payload));
      return true;
    },
  });
  const rpc = {
    method: "launcher.readiness",
    id: "probe",
    params: {},
    services: {},
    requestIsCurrent: () => current,
    route: {
      scope: "connection",
      connectionId: "host-a",
      generation: 7,
      isCurrent: () => current,
    },
    connection: {
      sshHost: () => {
        hostReads++;
        return host;
      },
      remotePlatform: "linux",
      ...herdrRuntimeFixture({
        call: async (method: string) => {
          calls.push(method);
          return { manifests: [{ agent: "codex" }] };
        },
      }),
    },
    sendReply: publisher.send,
    sendError: (context: string, error: Error) =>
      publisher.send(
        { id: "probe", error: { message: error.message } },
        context,
      ),
  } as unknown as ConnectionRpcContext;
  return {
    rpc,
    messages,
    calls,
    retire: () => {
      current = false;
    },
    replaceHost: () => {
      host = "replacement.example";
    },
    hostReads: () => hostReads,
  };
}

const found = {
  code: 0,
  stdout: "@@kind codex\n@@found\nLogged in using ChatGPT\n@@exit 0\n@@end\n",
  stderr: "",
};

test("probe uses the captured host across manifest discovery", async () => {
  const f = fixture();
  const manifests = Promise.withResolvers<unknown>();
  f.rpc.connection.herdr.call = async () => manifests.promise;
  const argv: string[][] = [];
  const pending = probeLauncher(f.rpc, async (args) => {
    argv.push(args);
    return found;
  });
  f.replaceHost();
  manifests.resolve({ manifests: [{ agent: "codex" }] });
  const result = await pending;
  expect(
    result.readiness.find((each) => each.kind === "codex")?.logged_in,
  ).toBe(true);
  // The registry's harnesses and the runtime's, as World publishes them.
  expect(result.kinds).toContain("claude");
  expect(result.kinds).toContain("codex");
  expect(argv).toHaveLength(1);
  expect(argv[0]).toContain("probe.example");
  expect(JSON.stringify(argv)).not.toContain("replacement.example");
  expect(f.hostReads()).toBe(1);
});

test("retirement during discovery prevents process work", async () => {
  const f = fixture();
  f.rpc.connection.herdr.call = async () => {
    f.retire();
    return { manifests: [{ agent: "codex" }] };
  };
  let ran = false;
  await expect(
    probeLauncher(f.rpc, async () => {
      ran = true;
      return found;
    }),
  ).rejects.toThrow(CONNECTION_CHANGED_DURING_REQUEST);
  expect(ran).toBe(false);
});

test("retirement during the process rejects the completed observation", async () => {
  const f = fixture();
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<typeof found>();
  const pending = probeLauncher(f.rpc, async () => {
    entered.resolve();
    return finish.promise;
  });
  await entered.promise;
  f.retire();
  f.replaceHost();
  finish.resolve(found);
  await expect(pending).rejects.toThrow(CONNECTION_CHANGED_DURING_REQUEST);
  expect(f.hostReads()).toBe(1);
});

test("readiness and catalog RPCs retain captured identity and Windows unknown", async () => {
  for (const method of ["launcher.readiness", "launcher.catalog"]) {
    const f = fixture();
    f.rpc.method = method;
    f.rpc.connection.remotePlatform = "windows";
    await handleLauncherRpc(f.rpc);
    expect(f.messages[0]).toMatchObject({
      connection_id: "host-a",
      connection_generation: 7,
    });
    const { readiness } = f.messages[0]!.result as {
      readiness: { kind: string }[];
    };
    expect(readiness.find((each) => each.kind === "codex")).toMatchObject({
      kind: "codex",
      installed: null,
      logged_in: null,
      probe: { state: "unsupported" },
    });
    expect(f.calls).toEqual(["server.agent_manifests"]);
  }
});

test("actual RPC rejects a retired result with its original envelope", async () => {
  for (const method of ["launcher.readiness", "launcher.catalog"]) {
    const f = fixture();
    f.rpc.method = method;
    f.rpc.connection.herdr.call = async () => {
      f.retire();
      return { manifests: [{ agent: "codex" }] };
    };
    await handleLauncherRpc(f.rpc);
    expect(f.messages).toEqual([
      {
        connection_id: "host-a",
        connection_generation: 7,
        id: "probe",
        error: { message: CONNECTION_CHANGED_DURING_REQUEST },
      },
    ]);
  }
});

test("with World's harness watch, the launcher lists the harnesses and answer World publishes", async () => {
  const { publishedCatalog } = await import("./launcher-probe");
  const asked: string[] = [];
  const row = (harness: string, installed: boolean) => ({
    harness,
    readiness: {
      kind: harness,
      installed,
      logged_in: installed ? true : null,
      can_log_in: false,
      probe: {
        source: "world-harness-probe" as const,
        state: "ok" as const,
        reason: "complete" as const,
        observed_at: 5,
      },
    },
    state: installed ? ("ready" as const) : ("not-installed" as const),
    supports: {} as never,
    skills: [],
    servers: [],
  });
  const services = (generation: number) => ({
    clock: { now: () => 42 },
    hostHarnesses: () => ({
      claimed: () => {},
      fresh: async (id: string) => {
        asked.push(id);
        return {
          generation,
          harnesses: [
            row("claude", true),
            // Only in the registry: this runtime's manifests omit it.
            row("omp", true),
            // Only the runtime reports it.
            row("cline", true),
            row("antigravity-cli", false),
          ],
        };
      },
    }),
  });
  const unasked = async (): Promise<never> => {
    throw new Error("the launcher never lists or probes on its own");
  };
  const catalog = await publishedCatalog(
    { connectionId: "host-a", services: services(7) } as never,
    7,
    unasked,
    unasked,
  );
  expect(asked).toEqual(["host-a"]);
  expect(catalog.kinds).toEqual(["claude", "omp", "cline", "antigravity-cli"]);
  expect(catalog.readiness.map((each) => [each.kind, each.installed])).toEqual([
    ["claude", true],
    ["omp", true],
    ["cline", true],
    ["antigravity-cli", false],
  ]);
  // A read of another generation is not this connection's: list and probe.
  const probed: string[][] = [];
  const other = await publishedCatalog(
    { connectionId: "host-a", services: services(6) } as never,
    7,
    async () => ["claude", "omp"],
    async (kinds) => {
      probed.push(kinds);
      return [catalog.readiness[0]!, catalog.readiness[1]!];
    },
  );
  expect(probed).toEqual([["claude", "omp"]]);
  expect(other.kinds).toEqual(["claude", "omp"]);
  // Without the watch (a narrow service), the same list probed here.
  const own = await publishedCatalog(
    { connectionId: "host-a", services: { clock: { now: () => 1 } } } as never,
    7,
    async () => ["claude"],
    async () => [catalog.readiness[0]!],
  );
  expect(own).toEqual({
    kinds: ["claude"],
    readiness: [catalog.readiness[0]!],
  });
});
