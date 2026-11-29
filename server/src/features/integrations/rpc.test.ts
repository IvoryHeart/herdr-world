import {
  TOWN_MASTER_SKILL_VERSION,
  WORLD_SKILL_VERSION,
} from "../../cli/integration";
import { afterEach, expect, test } from "bun:test";
import type { ServerWebSocket } from "bun";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createLegacyRoutingLogger } from "../../connections/protocol";
import { runCli } from "../../cli/index";
import { createTestCli, type TestCli } from "../../cli/test-context";
import { WORLD_HARNESSES } from "../../cli/integration-paths";
import { createRpcDispatcher } from "../../service/rpc-dispatch";
import { registeredVerb } from "../../verbs/registry";
import { object, text } from "../../verbs/declaration";
import { rpcInput, rpcOutput } from "../../verbs/rpc-contracts";
import { ACTORS } from "../../verbs/types";
import type { RpcServices } from "../../rpc/context";
import { composeFeatures } from "../compose";
import { createIntegrations } from "./service";
import { testFeatureKernel } from "../../testing/features";

let cli: TestCli;
afterEach(() => cli?.cleanup());

function harness() {
  cli = createTestCli();
  const ws = {} as ServerWebSocket<unknown>;
  const replies: any[] = [];
  const services = {
    clients: new Set([ws]),
    snapshotAdmission: { acknowledge: () => false },
    featureRpc: composeFeatures(
      testFeatureKernel({
        createIntegrations: (sources, owners) =>
          createIntegrations(sources, owners, () => cli.context.runtime),
      }),
    ).rpc,
    safeSend: (_ws: unknown, payload: string) => {
      replies.push(JSON.parse(payload));
      return true;
    },
    markRpcError() {},
    connectionManager: {
      readyRuntimeLease() {
        throw new Error("must not route through a Herdr connection");
      },
    },
  } as unknown as RpcServices;
  const dispatch = createRpcDispatcher(
    services,
    createLegacyRoutingLogger({ log() {} }),
  );
  let next = 0;
  const call = async (method: string, params?: unknown) => {
    const id = `r${++next}`;
    await dispatch(ws, JSON.stringify({ id, method, params }));
    const reply = replies.find((candidate) => candidate.id === id);
    if (reply.error) throw new Error(reply.error.message);
    return reply.result;
  };
  const cliStatus = async (name: string) => {
    cli.output.length = 0;
    expect(await runCli(["integration", "status", name], cli.context)).toBe(0);
    return cli.output.join("\n");
  };
  return { call, cliStatus, services, ws, dispatch, replies };
}

test("Settings list, install and uninstall run the CLI's installer and match its status", async () => {
  const { call, cliStatus } = harness();
  const { integrations } = await call("world.integration.list");
  expect(integrations.map((row: any) => row.harness)).toEqual([
    ...WORLD_HARNESSES,
  ]);
  expect(integrations.find((row: any) => row.harness === "omp")).toEqual({
    harness: "omp",
    skills: [],
    state: "unsupported",
    reason: "no documented skill folder",
    available_version: WORLD_SKILL_VERSION,
    shared_with: [],
  });
  expect(integrations.find((row: any) => row.harness === "codex")).toEqual({
    harness: "codex",
    skills: [
      {
        name: "herdr-world",
        state: "not_installed",
        path: "~/.agents/skills/herdr-world/SKILL.md",
        available_version: WORLD_SKILL_VERSION,
      },
      {
        name: "town-master",
        state: "not_installed",
        path: "~/.agents/skills/town-master/SKILL.md",
        available_version: TOWN_MASTER_SKILL_VERSION,
      },
    ],
    state: "not_installed",
    path: "~/.agents/skills/herdr-world/SKILL.md",
    available_version: WORLD_SKILL_VERSION,
    shared_with: ["pi", "kimi"],
  });
  expect(await cliStatus("codex")).toBe(
    "codex: not installed (~/.agents/skills/herdr-world/SKILL.md)\n  herdr-world: not installed (~/.agents/skills/herdr-world/SKILL.md)\n  town-master: not installed (~/.agents/skills/town-master/SKILL.md)",
  );

  await expect(
    call("world.integration.install", { harness: "codex" }),
  ).rejects.toThrow("~/.codex does not exist. Run codex first");
  mkdirSync(join(cli.home, ".codex"));
  const installed = await call("world.integration.install", {
    harness: "codex",
  });
  expect(installed.integration).toMatchObject({
    harness: "codex",
    state: "current",
    version: WORLD_SKILL_VERSION,
  });
  expect(await cliStatus("codex")).toBe(
    `codex: current (v${WORLD_SKILL_VERSION}) (~/.agents/skills/herdr-world/SKILL.md)\n  herdr-world: current (v${WORLD_SKILL_VERSION}) (~/.agents/skills/herdr-world/SKILL.md)\n  town-master: current (v${TOWN_MASTER_SKILL_VERSION}) (~/.agents/skills/town-master/SKILL.md)`,
  );
  // The shared files serve Pi and Kimi too.
  expect(
    (await call("world.integration.list")).integrations.find(
      (row: any) => row.harness === "kimi",
    ).state,
  ).toBe("current");

  const removed = await call("world.integration.uninstall", {
    harness: "codex",
  });
  expect(removed.integration.state).toBe("not_installed");
  expect(removed.integration.skills.map((skill: any) => skill.state)).toEqual([
    "not_installed",
    "not_installed",
  ]);
  expect(existsSync(join(cli.home, ".agents/skills/town-master"))).toBe(false);
  expect(existsSync(join(cli.home, ".agents/skills/herdr-world"))).toBe(false);
  expect(await cliStatus("codex")).toBe(
    "codex: not installed (~/.agents/skills/herdr-world/SKILL.md)\n  herdr-world: not installed (~/.agents/skills/herdr-world/SKILL.md)\n  town-master: not installed (~/.agents/skills/town-master/SKILL.md)",
  );

  // Settings removal carries the same durable preference as CLI removal.
  expect(await runCli(["integration", "sync"], cli.context)).toBe(0);
  expect(existsSync(join(cli.home, ".agents/skills/herdr-world"))).toBe(false);
  await call("world.integration.install", { harness: "codex" });
  expect(await runCli(["integration", "sync"], cli.context)).toBe(0);
  expect(existsSync(join(cli.home, ".agents/skills/herdr-world"))).toBe(true);

  await expect(
    call("world.integration.install", { harness: "omp" }),
  ).rejects.toThrow("omp: unsupported");
  await expect(
    call("world.integration.install", { harness: "bogus" }),
  ).rejects.toThrow("unknown harness");
  await expect(call("world.integration.install", {})).rejects.toThrow(
    "invalid parameters",
  );
});

test("World integration verbs are operator-only: agents and unauthenticated sockets are refused", async () => {
  for (const name of [
    "world.integration.list",
    "world.integration.install",
    "world.integration.uninstall",
  ]) {
    const verb = registeredVerb("rpc", name)!;
    expect(verb.input).toEqual(
      name.endsWith(".list") ? rpcInput(name) : object({ harness: text }),
    );
    expect(verb.output).toEqual(rpcOutput(name));
    expect(verb.capabilities).toEqual(["world"]);
    expect(verb.recovery).toBe(
      name.endsWith(".list") ? "read" : "reconcilable",
    );
    expect(verb.preconditions).toEqual(["operation owner validation"]);
    for (const actor of ACTORS)
      expect(verb.policy[actor]).toBe(actor === "browser" ? "allow" : "deny");
  }
  const { dispatch, replies, services, ws } = harness();
  mkdirSync(join(cli.home, ".codex"));
  services.clients.delete(ws);
  await dispatch(
    ws,
    JSON.stringify({
      id: "stranger",
      method: "world.integration.install",
      params: { harness: "codex" },
    }),
  );
  expect(replies[0]).toMatchObject({ command_evidence: { stage: "refused" } });
  expect(existsSync(join(cli.home, ".agents"))).toBe(false);
});
