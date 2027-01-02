import { expect, test } from "bun:test";
import { createTmuxRuntime, tmuxArgv, tmuxState } from "./runtime";
import type { TmuxConnectionProfile } from "../connections/profiles";
import { ConnectionManager } from "../connections/manager";
import { runtimeDescriptor } from "../../../shared/runtimeAbilities";
import { worldRuntimeRegistry } from "../world/runtime-registry";
import { WorldSnapshotService } from "../world/snapshot";

const profile: TmuxConnectionProfile = {
  id: "watch",
  label: "tmux",
  type: "local",
  runtime: "tmux",
  tmux_socket_path: "/run/tmux-fixture/socket",
  enabled: true,
  auto_connect: true,
};
const row = (command = "codex", pid = "2", server = "10", state = "") =>
  [
    "$0",
    "Agents",
    "@0",
    "Review",
    "%0",
    pid,
    command,
    "/fixture",
    "80",
    "24",
    state,
    server,
    "100",
    "/run/tmux-fixture/socket",
    "3.4",
    "/dev/pts/fixture",
  ].join("\x1f") + "\n";

function fixture(enabled = true) {
  let text = row(),
    current = true,
    calls = 0,
    foregroundPid = 2,
    foregroundProgram: string | null = null;
  const timers = new Set<() => void>();
  const failed: unknown[] = [];
  const runtime = createTmuxRuntime({
    profile: { ...profile, enabled },
    context: {
      generation: 1,
      isCurrent: () => current,
      reportError: (error) => {
        failed.push(error);
        current = false;
      },
    },
    scheduler: {
      schedule(callback, ms) {
        expect(ms).toBe(2000);
        timers.add(callback);
        return { cancel: () => timers.delete(callback) };
      },
    },
    changed() {},
    failed: (error) => failed.push(error),
    run: async (argv) => {
      calls++;
      if (argv.includes("list-clients")) return "";
      if (argv[0] === "ps")
        return `${foregroundPid} ${foregroundPid} ${foregroundPid} pts/fixture Fri Jan 1 00:00:00 2027 ${foregroundProgram ?? text.split("\x1f")[6] ?? "codex"}\n`;
      expect(argv).toContain("-N");
      return argv.includes("capture-pane")
        ? "state=working is only screen text\n"
        : text;
    },
  });
  return {
    runtime,
    failed,
    timers,
    calls: () => calls,
    set: (value: string) => {
      text = value;
    },
    replaceProcess: () => {
      foregroundPid++;
    },
    wrapProcess: () => {
      foregroundProgram = "wrapper";
    },
    retire: () => {
      current = false;
    },
  };
}

test("disabled and retired tmux make no native calls", async () => {
  const off = fixture(false);
  await expect(off.runtime.startTransport()).rejects.toThrow("off");
  expect(off.calls()).toBe(0);
  const retired = fixture();
  retired.retire();
  await expect(retired.runtime.startTransport()).rejects.toThrow("retired");
  expect(retired.calls()).toBe(0);
});

test("tmux enumerates rooms, terminals and registry harnesses; state never comes from the screen", async () => {
  const f = fixture();
  const [rooms, tabs, panes, agents] = await Promise.all([
    f.runtime.operations.listWorkspaces(),
    f.runtime.operations.listTabs(),
    f.runtime.operations.listTerminals(),
    f.runtime.operations.listAgents(),
  ]);
  expect(f.calls()).toBe(3);
  expect(rooms.workspaces?.[0]?.label).toBe("Agents");
  expect(tabs.tabs).toHaveLength(1);
  const pane = panes.panes![0]!;
  expect(agents.agents).toHaveLength(1);
  expect(pane.agent).toBe("codex");
  expect(pane.agent_status).toBe("unknown");
  expect(pane.state_reason).toContain("OSC 7501");
  const resource = pane.screen_resource as { pane: string; occupant: string };
  expect(await f.runtime.readScreen(resource.pane, resource.occupant)).toEqual({
    text: "state=working is only screen text\n",
  });
  f.set(row("bash"));
  expect((await f.runtime.operations.listAgents()).agents).toEqual([]);
  expect((await f.runtime.operations.listTerminals()).panes?.[0]?.agent).toBe(
    "",
  );
  await f.runtime.stop();
});

test("OSC clear, unknown reports and error remain adapter-local source states", () => {
  for (const state of ["working", "idle", "blocked", "done", "error"])
    expect(tmuxState(state)).toBe(state);
  for (const state of ["", "clear", "away", "new", "state=working"])
    expect(tmuxState(state)).toBe("unknown");
});

test("an unverified foreground never advertises a readable occupant", async () => {
  const f = fixture();
  f.wrapProcess();
  const pane = (await f.runtime.operations.listTerminals()).panes![0]!;
  expect(pane.foreground_verified).toBe(false);
  expect(pane.screen_resource).toBeUndefined();
  expect(pane.agent_status).toBe("unknown");
  await expect(
    f.runtime.readScreen(String(pane.pane_id), String(pane.occupant_id)),
  ).rejects.toThrow();
  await f.runtime.stop();
});

test("occupant change and restart reject old screen targets before capture", async () => {
  const f = fixture();
  await f.runtime.startTransport();
  const pane = (await f.runtime.operations.listTerminals()).panes![0]!;
  const screen = pane.screen_resource as { pane: string; occupant: string };
  f.replaceProcess();
  await expect(
    f.runtime.readScreen(screen.pane, screen.occupant),
  ).rejects.toThrow("occupant changed");
  f.set(row("claude", "3"));
  const before = f.calls();
  await expect(
    f.runtime.readScreen(screen.pane, screen.occupant),
  ).rejects.toThrow("occupant changed");
  expect(f.calls() - before).toBe(3);
  f.set(row("codex", "2", "11"));
  await expect(f.runtime.operations.listTerminals()).rejects.toThrow(
    "restarted",
  );
  await f.runtime.stop();
});

test("incomplete or oversized tmux lists never become empty authoritative lists", async () => {
  const f = fixture();
  f.set("malformed\n");
  await expect(f.runtime.startTransport()).rejects.toThrow("incomplete");
  f.set(row().repeat(2049));
  await expect(f.runtime.operations.listTerminals()).rejects.toThrow(
    "pane limit",
  );
  f.set("x".repeat(2 * 1024 * 1024 + 1));
  await expect(f.runtime.operations.listTerminals()).rejects.toThrow(
    "byte limit",
  );
  await f.runtime.stop();
});

test("SSH tmux uses the existing OpenSSH destination and existing-only command", () => {
  const argv = tmuxArgv(
    { ...profile, type: "ssh", ssh_destination: "fixture.example" },
    ["list-panes", "-a"],
  );
  expect(argv[0]).toBe("ssh");
  expect(argv).toContain("fixture.example");
  expect(argv.at(-1)).toContain("'-N'");
  expect(argv.at(-1)).toContain("'list-panes'");
});

test("third provider shares runtime leases and retains stale topology without authority", async () => {
  let text = row();
  const manager = new ConnectionManager<ReturnType<typeof createTmuxRuntime>>(
    "watch",
  );
  manager.register({
    identity: { id: "watch", label: "tmux", source: "test" },
    createRuntime: (context) =>
      createTmuxRuntime({
        profile,
        context,
        scheduler: { schedule: () => ({ cancel() {} }) },
        changed() {},
        failed() {},
        run: async (argv) =>
          argv[0] === "ps"
            ? "2 2 2 pts/fixture Fri Jan 1 00:00:00 2027 codex\n"
            : text,
      }),
  });
  const registry = worldRuntimeRegistry([
    { descriptor: runtimeDescriptor("tmux")!, manager },
  ]);
  await manager.start("watch");
  const lease = registry.readyRuntimeLease("watch")!;
  const snapshots = new WorldSnapshotService(registry, () => 1000);
  const fresh = (await snapshots.snapshot()).connections[0]!;
  expect(fresh.runtime).toBe("tmux");
  expect(fresh.authority?.view_only).toBe("Watching only");
  expect(fresh.authority?.actions?.agent).toBeUndefined();
  expect(fresh.snapshot?.panes[0]?.facts).toHaveProperty("screen");
  await manager.stop("watch");
  expect(lease.isCurrent()).toBe(false);
  const stale = (await snapshots.snapshot()).connections[0]!;
  expect(stale.stale).toBe(true);
  expect(stale.actionable).toBe(false);
  expect(stale.snapshot?.panes).toHaveLength(1);
  expect(stale.authority?.actions).toBeUndefined();
  text = row("codex", "2", "12");
  await manager.start("watch");
  expect(manager.status("watch").generation).toBeGreaterThan(lease.generation);
  await expect(lease.runtime.readScreen("old", "old")).rejects.toThrow(
    "retired",
  );
  await manager.stopAll();
});
