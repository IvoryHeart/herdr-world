import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ConnectionManager,
  type ConnectionRuntime,
  type ConnectionRuntimeContext,
} from "../connections/manager";
import {
  ConnectionProfileService,
  loadConnectionProfileBootstrap,
  type TuiManagedProfile,
} from "../connections/profile-service";
import { ConnectionProfileStore } from "../connections/profiles";
import { coreSessionPlace } from "../connections/container-profile";
import { silentLogger } from "../utils/logger";
import { createCoreConnections } from "./connections";
import { CoreFenceError, CoreOperationFence } from "./fence";
import {
  type FloatShellOwner,
  type FloatShellPush,
  FloatShellRefusal,
  FloatShellService,
  floatShellName,
} from "./float-shell";
import { parseCoreKillConfirmation, planCoreKill } from "./operations";
import type { CoreConnectionRuntime } from "./runtime";
import { until } from "./testing/core-world";
import { FakeCore, type FakeCoreOptions } from "./testing/fake-core";
import { CORE_FLOAT_LABEL, coreFolderWorkspaceId } from "./topology";
import { localCoreTransport } from "./transport";
import { STREAM_WINDOW } from "./wire";

// Every expectation about core's replies follows a capture of the official
// 0.1.20 release under scratch directories (name_taken, the paused-then-
// resumed first paint, CLOSE with finish facts, `rm` answering a kill
// `not_found`); `core.live.test.ts` repeats the flow against a real core.

const roots: string[] = [];
const cores: Array<{ fake: FakeCore; socket: string }> = [];
const services: Array<{ stopSupervision(): void }> = [];
afterEach(async () => {
  for (const service of services.splice(0)) service.stopSupervision();
  for (const { fake, socket } of cores.splice(0)) fake.kill(socket);
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

async function world(options: FakeCoreOptions = {}) {
  const root = mkdtempSync(join(tmpdir(), "hcw-f-"));
  roots.push(root);
  const core = createCoreConnections({
    logger: silentLogger,
    changed: () => {},
    profiles: () => service,
    transportFor: (profile) =>
      localCoreTransport(coreSessionPlace(profile).stateDir),
  });
  const store = new ConnectionProfileStore({
    path: join(root, "data", "connections.json"),
  });
  const service: ConnectionProfileService<ConnectionRuntime, never> =
    new ConnectionProfileService({
      manager: new ConnectionManager<ConnectionRuntime>("startup-default"),
      core: core.support as never,
      store,
      bootstrap: loadConnectionProfileBootstrap({
        store,
        startupProfile: {
          id: "startup-default",
          label: "Default",
          type: "local",
          control_socket_path: "/synthetic/herdr.sock",
          client_socket_path: "/synthetic/herdr-client.sock",
          auto_connect: false,
        },
        explicitStartupOverride: false,
      }),
      createRuntime:
        (profile: TuiManagedProfile) =>
        (context: ConnectionRuntimeContext) => ({
          identity: {
            id: profile.id,
            label: profile.label,
            source: "local-profile",
          },
          context,
          startTransport: async () => {},
          startBackground: () => {},
          stop: async () => {},
        }),
      retry: { baseDelayMs: 5, maxDelayMs: 20, random: () => 0 },
    });
  services.push(service);
  const fake = new FakeCore({ heartbeatMs: 60_000, ...options });
  const stateDir = join(root, "core", "state");
  const socket = await fake.listen(stateDir, join(root, "core", "run"));
  cores.push({ fake, socket });
  const manager =
    core.manager as unknown as ConnectionManager<CoreConnectionRuntime>;
  const floats = new FloatShellService({
    lease: (id) => manager.readyRuntimeLease(id),
  });
  const connect = async (id = "box") => {
    await service.create({
      id,
      label: id,
      type: "local",
      runtime: "herdr-core",
      core_session: "default",
      core_state_dir: stateDir,
      auto_connect: true,
    } as never);
    await until(() => manager.status(id).state === "ready");
    return manager.readyRuntimeLease(id)!;
  };
  return { root, fake, socket, stateDir, manager, floats, connect };
}

/** A browser socket: what it was sent, decoded, and how far behind it is. */
function browser() {
  const pushes: FloatShellPush[] = [];
  let behind = 0;
  const owner: FloatShellOwner & {
    pushes: FloatShellPush[];
    output(stream: string): string;
    bytes(stream: string): number;
    closed(stream: string): FloatShellPush | undefined;
    setBehind(bytes: number): void;
  } = {
    pushes,
    send: (push) => {
      pushes.push(push);
      return true;
    },
    buffered: () => behind,
    setBehind: (bytes) => {
      behind = bytes;
    },
    output: (stream) =>
      new TextDecoder().decode(
        Buffer.concat(
          pushes
            .filter((p) => p.type === "float_output" && p.stream === stream)
            .map((p) => Buffer.from((p as { data: string }).data, "base64")),
        ),
      ),
    bytes: (stream) =>
      pushes
        .filter((p) => p.type === "float_output" && p.stream === stream)
        .reduce(
          (sum, p) =>
            sum + Buffer.from((p as { data: string }).data, "base64").length,
          0,
        ),
    closed: (stream) =>
      pushes.find((p) => p.type === "float_closed" && p.stream === stream),
  };
  return owner;
}

const agentFields = {
  argv: ["claude"],
  reported: true,
  status: { state: "idle" },
  cwd: "/srv/example/repo",
  foreground: {
    pid: 7,
    name: "claude",
    argv: ["claude"],
    cwd: "/srv/example/repo/web",
  },
};

/** The agent sits in no shared space, so its room is its working folder. */
const AGENT_ROOM = coreFolderWorkspaceId(agentFields.cwd);

const runCalls = (fake: FakeCore) =>
  fake.calls.filter((call) => call.method === "terminal.run");

describe("World float shell on herdr-core", () => {
  test("opens the room's shell in the agent's folder, unplaced and labelled, out of the read model", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const opened = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 100, rows: 30 },
    });
    expect(opened).toMatchObject({
      name: floatShellName(AGENT_ROOM),
      room: AGENT_ROOM,
      created: true,
    });
    expect(opened.name).toMatch(/^[a-z0-9._-]{1,32}$/);
    expect(runCalls(w.fake)).toEqual([
      {
        method: "terminal.run",
        params: {
          name: opened.name,
          cwd: "/srv/example/repo/web",
          labels: { [CORE_FLOAT_LABEL]: AGENT_ROOM },
          size: { cols: 100, rows: 30 },
          no_parent: true,
          no_notify: true,
          rm: true,
        },
      },
    ]);
    // Nothing reaches the browser before it holds the reply naming the stream.
    expect(tab.pushes).toEqual([]);
    w.floats.start(tab, opened.stream);
    await until(() => tab.output(opened.stream).includes("$ "));
    // Never `caller`, never agent argv, never placement.
    const params = JSON.stringify(w.fake.calls);
    expect(params).not.toContain("caller");
    expect(params).not.toContain("herdr.space");
    // A float shell is a view's scratch shell, never a desk.
    await until(() => Boolean(lease.runtime.core.terminal(opened.address)));
    const { panes } = await lease.runtime.operations.listTerminals();
    expect((panes ?? []).map((p) => p.terminal_id)).toEqual([agent]);
  });

  test("typed keys reach the shell; a UTF-8 character split across reads arrives whole", async () => {
    const w = await world({ splitWritesAt: 3 });
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    w.floats.input(tab, stream, new TextEncoder().encode("echo hé-€\r"));
    await until(() => tab.output(stream).includes("echo hé-€\r\n"));
    expect(w.fake.typed.get(address)).toBe("echo hé-€\r");
    // World forwards bytes; only the browser's terminal decodes them.
    expect(tab.output(stream)).not.toContain("�");
  });

  test("a second browser joins the same shell: core's unique name keeps one per room", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const [a, b] = [browser(), browser()];
    const request = {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    };
    const [first, second] = await Promise.all([
      w.floats.open(a, request),
      w.floats.open(b, request),
    ]);
    expect(first.address).toBe(second.address);
    expect([first.created, second.created].sort()).toEqual([false, true]);
    // The loser was refused by core itself, then joined.
    expect(runCalls(w.fake).length).toBe(2);
    expect(
      [...lease.runtime.core.mirror.terminals()].filter(
        (t) => t.name === first.name,
      ).length,
    ).toBe(1);
    expect(w.fake.viewersOf(first.address).length).toBe(2);
  });

  test("a terminal World didn't start holding the name is never attached", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    w.fake.create({ name: floatShellName(AGENT_ROOM) });
    const lease = await w.connect();
    const tab = browser();
    await expect(
      w.floats.open(tab, {
        connectionId: "box",
        generation: lease.generation,
        terminal: agent,
        size: { cols: 80, rows: 24 },
      }),
    ).rejects.toThrow("A terminal World didn't start holds the name");
    expect(w.fake.calls.map((c) => c.method)).not.toContain("terminal.attach");
    expect(w.fake.calls.map((c) => c.method)).not.toContain("terminal.run");
  });

  test("hide leaves it running at core's headless size; reopening shows the same shell", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const request = {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 90, rows: 20 },
    };
    const first = await w.floats.open(tab, request);
    w.floats.start(tab, first.stream);
    w.floats.resize(tab, first.stream, { cols: 120, rows: 40 });
    await until(() => w.fake.terminal(first.address)?.cols === 120);
    w.floats.hide(tab, first.stream);
    await until(() => w.fake.viewersOf(first.address).length === 0);
    expect(w.fake.terminal(first.address)).toMatchObject({
      state: "live",
      cols: 200,
      rows: 120,
    });
    expect(tab.closed(first.stream)).toBeUndefined();
    expect(() =>
      w.floats.input(tab, first.stream, new Uint8Array([97])),
    ).toThrow(FloatShellRefusal);
    await until(() => Boolean(lease.runtime.core.terminal(first.address)));
    const again = await w.floats.open(tab, request);
    expect(again).toMatchObject({ address: first.address, created: false });
    expect(runCalls(w.fake).length).toBe(1);
  });

  test("exit in the shell closes every view; core removes it", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    w.floats.input(tab, stream, new TextEncoder().encode("exit\r"));
    await until(() => Boolean(tab.closed(stream)));
    expect(tab.closed(stream)).toMatchObject({
      reason: "The shell exited",
      ended: true,
    });
    expect(w.fake.terminal(address)).toBeUndefined();
    expect(w.floats.openStreams).toBe(0);
  });

  test("stop ends exactly the room's shell, and core's rm-race not_found counts as ended", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    await until(() => Boolean(lease.runtime.core.terminal(address)));
    await w.floats.stop(tab, stream);
    await until(() => Boolean(tab.closed(stream)));
    expect(tab.closed(stream)).toMatchObject({
      reason: "The shell was ended",
      ended: true,
    });
    expect(w.fake.terminal(agent)?.state).toBe("live");
    expect(w.fake.calls.filter((c) => c.method === "terminal.kill")).toEqual([
      { method: "terminal.kill", params: { terminal: address } },
    ]);
  });

  test("stop names what dies with the shell: nothing ends until it is confirmed", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    await until(() => Boolean(lease.runtime.core.terminal(address)));
    // An agent started from the shell (`hc run`): core ends it with the shell.
    const child = w.fake.create({
      ...agentFields,
      parent: address,
      die_with_parent: true,
      name: "helper",
    });
    await until(() => Boolean(lease.runtime.core.terminal(child)));
    await expect(w.floats.stop(tab, stream)).rejects.toThrow(
      "helper would end too, and you did not confirm it. Nothing was ended.",
    );
    const plan = await planCoreKill(lease, [address]);
    expect(plan.descendants.map((d) => d.address)).toEqual([child]);
    const confirmation = parseCoreKillConfirmation({
      core_id: plan.core_id,
      terminals: [...plan.roots, ...plan.descendants],
    });
    // A confirmation that leaves the child out is refused.
    const shortened = {
      ...confirmation,
      terminals: confirmation.terminals.filter((t) => t.address !== child),
    };
    await expect(w.floats.stop(tab, stream, shortened)).rejects.toThrow(
      "Nothing was ended",
    );
    expect(w.fake.calls.map((c) => c.method)).not.toContain("terminal.kill");
    expect(w.fake.terminal(child)?.state).toBe("live");
    expect(await w.floats.stop(tab, stream, confirmation)).toEqual({
      alsoEnded: [],
    });
    expect(w.fake.calls.filter((c) => c.method === "terminal.kill")).toEqual([
      { method: "terminal.kill", params: { terminal: address } },
    ]);
  });

  test("a child started while core handles the kill is named, though rm removed the shell", async () => {
    // The checker's repro: the shell is `rm`, so core answers the kill
    // `not_found`, and a die-with-parent child started during the kill
    // dispatch ends with it. World names it rather than report a clean end.
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    await until(() => Boolean(lease.runtime.core.terminal(address)));
    const plan = await planCoreKill(lease, [address]);
    expect(plan.descendants).toEqual([]);
    const confirmation = parseCoreKillConfirmation({
      core_id: plan.core_id,
      terminals: plan.roots,
    });
    let late = "";
    w.fake.onCall = (method) => {
      if (method !== "terminal.kill" || late) return;
      late = w.fake.create({
        ...agentFields,
        parent: address,
        die_with_parent: true,
        name: "late-helper",
      });
    };
    const outcome = await w.floats.stop(tab, stream, confirmation);
    w.fake.onCall = null;
    expect(w.fake.terminal(address)).toBeUndefined();
    expect(w.fake.terminal(late)?.state).toBe("finished");
    expect(outcome).toEqual({
      alsoEnded: [{ address: late, name: "late-helper" }],
    });
  });

  test("a replaced occupant is never ended: the kill fence refuses before dispatch", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    await until(() => Boolean(lease.runtime.core.terminal(address)));
    const fence = CoreOperationFence.admit(lease, address, null, {
      foreground: false,
    });
    const occupancy = lease.runtime.core.occupancy(address);
    w.fake.replaceWithShell(address);
    await until(() => lease.runtime.core.occupancy(address) !== occupancy);
    const kill = lease.runtime.shells.kill(fence);
    await expect(kill).rejects.toBeInstanceOf(CoreFenceError);
    await expect(kill).rejects.toMatchObject({ reason: "occupant-replaced" });
    expect(w.fake.calls.map((c) => c.method)).not.toContain("terminal.kill");
  });

  test("the shell's own programs never fence it: a foreground change keeps the view and stop", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    await until(() => Boolean(lease.runtime.core.terminal(address)));
    w.fake.foreground(address, {
      pid: 9,
      name: "vim",
      argv: ["vim"],
      cwd: "/srv/example",
    });
    await until(
      () =>
        (lease.runtime.core.terminal(address)?.foreground as { name?: string })
          ?.name === "vim",
    );
    w.floats.input(tab, stream, new TextEncoder().encode(":q"));
    // Another browser joins while the shell's foreground changes under the
    // attach in flight: the program is the same, so the view opens.
    w.fake.onCall = (method) => {
      if (method === "terminal.attach")
        w.fake.foreground(address, {
          pid: 10,
          name: "sh",
          argv: ["sh"],
          cwd: "/srv",
        });
    };
    const other = browser();
    const joined = await w.floats.open(other, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    expect(joined).toMatchObject({ address, created: false });
    w.fake.onCall = (method) => {
      if (method === "terminal.kill")
        w.fake.foreground(address, {
          pid: 11,
          name: "top",
          argv: ["top"],
          cwd: "/srv",
        });
    };
    await w.floats.stop(tab, stream);
    await until(() => Boolean(tab.closed(stream)));
  });

  test("kill -9 of core mid-stream closes the view; the old stream never resumes on the new core", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    w.fake.output(address, "x".repeat(10_000));
    w.fake.kill(w.socket);
    await until(() => Boolean(tab.closed(stream)));
    expect(tab.closed(stream)).toMatchObject({ ended: false });
    expect(w.floats.openStreams).toBe(0);
    expect(() => w.floats.input(tab, stream, new Uint8Array([97]))).toThrow(
      FloatShellRefusal,
    );
    // Holders keep the shell; the next core serves it at the same address.
    w.fake.revive();
    await w.fake.listen(w.stateDir, join(w.root, "core", "run"));
    await until(() => w.manager.status("box").state === "ready");
    const next = w.manager.readyRuntimeLease("box")!;
    expect(next.generation).toBeGreaterThan(lease.generation);
    // The old generation is refused, never retargeted.
    await expect(
      w.floats.open(tab, {
        connectionId: "box",
        generation: lease.generation,
        terminal: agent,
        size: { cols: 80, rows: 24 },
      }),
    ).rejects.toThrow("reconnected");
    const again = await w.floats.open(tab, {
      connectionId: "box",
      generation: next.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    expect(again).toMatchObject({ address, created: false });
  });

  test("lost ordering (an oversized missed, a heartbeat jump) closes views until reacquired", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    w.fake.suppressEvents(1);
    w.fake.heartbeatNow();
    await until(() => Boolean(tab.closed(stream)));
    await until(
      () =>
        w.manager.status("box").state === "ready" &&
        w.manager.status("box").generation > lease.generation,
    );
  });

  test("exhausted credit: a browser that falls behind holds core's stream, then catches up", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { stream, address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.start(tab, stream);
    await until(() => tab.bytes(stream) > 0);
    tab.setBehind(4 << 20);
    const before = tab.bytes(stream);
    const burst = STREAM_WINDOW * 3;
    w.fake.output(address, new Uint8Array(burst).fill(0x61));
    // Core sends up to its window and stops: wait for the window to fill.
    await until(() => tab.bytes(stream) - before >= STREAM_WINDOW - 65_536);
    // Core sent only its window; nothing more until World returns credit.
    expect(tab.bytes(stream) - before).toBeLessThanOrEqual(STREAM_WINDOW);
    tab.setBehind(0);
    await until(() => tab.bytes(stream) - before === burst, 4_000);
  });

  test("a browser that leaves releases its views; shells keep running", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const tab = browser();
    const { address } = await w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    w.floats.release(tab);
    await until(() => w.fake.viewersOf(address).length === 0);
    expect(w.fake.terminal(address)?.state).toBe("live");
    expect(w.floats.openStreams).toBe(0);
  });

  test("a browser that leaves while core attaches: the late attachment is left at once", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const shells = lease.runtime.shells;
    const attach = shells.attach.bind(shells);
    let detached = 0;
    let arrive!: () => void;
    const held = new Promise<void>((done) => {
      arrive = done;
    });
    let attaching!: () => void;
    const started = new Promise<void>((done) => {
      attaching = done;
    });
    Object.assign(shells, {
      attach: async (...args: Parameters<typeof attach>) => {
        attaching();
        await held;
        const attachment = await attach(...args);
        return Object.assign(Object.create(attachment), {
          detach: () => {
            detached += 1;
            attachment.detach();
          },
        });
      },
    });
    const tab = browser();
    const opening = w.floats.open(tab, {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    });
    await started;
    w.floats.release(tab);
    arrive();
    await expect(opening).rejects.toThrow("closed while it opened");
    expect(detached).toBe(1);
    expect(w.floats.openStreams).toBe(0);
    // The shell it started keeps running, with no viewer left behind.
    const name = floatShellName(AGENT_ROOM);
    await until(() =>
      lease.runtime.core.mirror.terminals().some((t) => t.name === name),
    );
    const shell = lease.runtime.core.mirror
      .terminals()
      .find((t) => t.name === name)!;
    expect(w.fake.terminal(shell.address)?.state).toBe("live");
    await until(() => w.fake.viewersOf(shell.address).length === 0);
    expect(tab.pushes).toEqual([]);
  });

  test("a browser that leaves while the shell starts never attaches", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const shells = lease.runtime.shells;
    const run = shells.run.bind(shells);
    let attaches = 0;
    const tab = browser();
    Object.assign(shells, {
      run: async (...args: Parameters<typeof run>) => {
        const record = await run(...args);
        w.floats.release(tab);
        return record;
      },
      attach: async () => {
        attaches += 1;
        throw new Error("attached after the browser left");
      },
    });
    await expect(
      w.floats.open(tab, {
        connectionId: "box",
        generation: lease.generation,
        terminal: agent,
        size: { cols: 80, rows: 24 },
      }),
    ).rejects.toThrow("closed while it opened");
    expect(attaches).toBe(0);
    expect(w.floats.openStreams).toBe(0);
  });

  test("a reopen names its room: an address now in another room is refused", async () => {
    const w = await world();
    const agent = w.fake.create(agentFields);
    const lease = await w.connect();
    const request = {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    };
    await expect(
      w.floats.open(browser(), { ...request, room: "hc:space:elsewhere" }),
    ).rejects.toThrow("another room");
    expect(runCalls(w.fake)).toEqual([]);
    const opened = await w.floats.open(browser(), {
      ...request,
      room: AGENT_ROOM,
    });
    expect(opened.room).toBe(AGENT_ROOM);
  });

  test("refusals: a core without shells, a connection not ready, an agent gone", async () => {
    const trimmed = await world();
    trimmed.fake.withoutMethods.add("terminal.run");
    const agent = trimmed.fake.create(agentFields);
    const lease = await trimmed.connect();
    const tab = browser();
    const request = {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    };
    await expect(trimmed.floats.open(tab, request)).rejects.toThrow(
      "does not offer shells",
    );
    expect(runCalls(trimmed.fake)).toEqual([]);

    const w = await world();
    const live = w.fake.create(agentFields);
    const current = await w.connect();
    const valid = {
      ...request,
      generation: current.generation,
      terminal: live,
    };
    await expect(
      w.floats.open(tab, { ...valid, connectionId: "nope" }),
    ).rejects.toThrow("not ready");
    await expect(
      w.floats.open(tab, { ...valid, terminal: "t99" }),
    ).rejects.toThrow("no longer running");
    await expect(
      w.floats.open(tab, { ...valid, size: { cols: Number.NaN, rows: 4 } }),
    ).rejects.toThrow("size");
    expect(runCalls(w.fake)).toEqual([]);
  });

  test("a folder core cannot start a shell in is refused with core's reason", async () => {
    const w = await world();
    const agent = w.fake.create({
      ...agentFields,
      foreground: { ...agentFields.foreground, cwd: "/nonexistent/example" },
    });
    const lease = await w.connect();
    await expect(
      w.floats.open(browser(), {
        connectionId: "box",
        generation: lease.generation,
        terminal: agent,
        size: { cols: 80, rows: 24 },
      }),
    ).rejects.toThrow("could not start a shell there");
  });

  test("rooms follow the read model: an app-placed agent gets its space's own shell", async () => {
    const w = await world();
    const placed = w.fake.create({
      ...agentFields,
      // Labels never place: only the shared layout does.
      labels: { "herdr.space": "elsewhere", where: "Elsewhere / main" },
    });
    const loose = w.fake.create(agentFields);
    w.fake.setDocument("herdr-app", {
      spaces: [
        {
          id: "s1",
          name: "Web",
          tabs: [
            {
              id: "c1",
              name: "main",
              root: { type: "block", content: { terminal: placed } },
            },
          ],
        },
      ],
    });
    const lease = await w.connect();
    const tab = browser();
    const request = (terminal: string) => ({
      connectionId: "box",
      generation: lease.generation,
      terminal,
      size: { cols: 80, rows: 24 },
    });
    const a = await w.floats.open(tab, request(placed));
    const b = await w.floats.open(tab, request(loose));
    expect(a.room).toBe("hc:space:s1");
    expect(b.room).toBe(AGENT_ROOM);
    expect(a.address).not.toBe(b.address);
    expect(a.name).not.toBe(b.name);
  });

  test("a long folder room still recognises its shell under core's 80-character labels", async () => {
    const w = await world();
    const deep = `/srv/example/${"nested-folder/".repeat(8)}repo`;
    const agent = w.fake.create({
      ...agentFields,
      cwd: deep,
      foreground: { ...agentFields.foreground, cwd: deep },
    });
    const lease = await w.connect();
    const request = {
      connectionId: "box",
      generation: lease.generation,
      terminal: agent,
      size: { cols: 80, rows: 24 },
    };
    const room = coreFolderWorkspaceId(deep);
    expect(room.length).toBeLessThanOrEqual(80);
    const first = await w.floats.open(browser(), request);
    expect(first).toMatchObject({ room, created: true });
    const { labels } = runCalls(w.fake)[0]!.params as {
      labels: Record<string, string>;
    };
    expect(labels[CORE_FLOAT_LABEL]!.length).toBeLessThanOrEqual(80);
    const again = await w.floats.open(browser(), request);
    expect(again).toMatchObject({ address: first.address, created: false });
  });
});
