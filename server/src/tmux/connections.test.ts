import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectionManager } from "../connections/manager";
import {
  ConnectionProfileService,
  loadConnectionProfileBootstrap,
} from "../connections/profile-service";
import { ConnectionProfileStore, isTmuxProfile } from "../connections/profiles";
import { createTmuxProvider } from "../service/tmux-provider";
import { tmuxFixtureProfile } from "./fixture";
import { silentLogger } from "../utils/logger";
import {
  createHostDiscoverer,
  TMUX_PROVIDER,
} from "../connections/host-discovery";

test("tmux discovery is existing-only and stores presence with opt-in off", async () => {
  const commands: string[][] = [];
  const discover = createHostDiscoverer([TMUX_PROVIDER], async (argv) => {
    commands.push(argv);
    return { code: 0, stdout: "found\ntmux 3.4\n", stderr: "" };
  });
  const found = await discover(
    {
      id: "host-local",
      label: "This computer",
      type: "local",
      auto_connect: true,
    },
    [],
  );
  expect(found[0]?.version).toBe("3.4");
  expect(found[0]?.profile).toMatchObject({
    runtime: "tmux",
    enabled: false,
    auto_connect: false,
  });
  expect(commands[0]?.at(-1)).toContain("tmux -N list-sessions");
  expect(commands[0]?.at(-1)).not.toContain("start-server");
  const saved = { ...found[0]!.profile, enabled: true, auto_connect: true };
  expect(
    (
      await discover(
        {
          id: "host-local",
          label: "This computer",
          type: "local",
          auto_connect: true,
        },
        [saved],
      )
    )[0]?.profile,
  ).toEqual(saved);
});

test("tmux opt-in uses the existing saved connection; host reconnect cannot enable it", async () => {
  const root = mkdtempSync(join(tmpdir(), "world-tmux-connections-"));
  const local = {
    id: "local",
    label: "Local",
    type: "local" as const,
    control_socket_path: "/run/herdr-fixture/control.sock",
    client_socket_path: "/run/herdr-fixture/client.sock",
    auto_connect: true,
  };
  const store = new ConnectionProfileStore({
    path: join(root, "connections.json"),
  });
  const manager = new ConnectionManager("local");
  let service: ConnectionProfileService;
  const provider = createTmuxProvider({
    defaultId: "local",
    scheduler: { schedule: () => ({ cancel() {} }) },
    logger: silentLogger,
    catalogueChanged() {},
    invalidate() {},
    failed: (id, error) => service.runtimeFailed(id, error),
  });
  try {
    await store.save({
      version: 3,
      default_connection_id: "local",
      profiles: [local, tmuxFixtureProfile],
    });
    const initial = store.load();
    service = new ConnectionProfileService({
      discoverHost: async (_host, profiles) =>
        profiles.map((profile) => ({ profile, version: "fixture" })),
      manager,
      providers: [provider.profiles],
      store,
      bootstrap: loadConnectionProfileBootstrap({
        store,
        startupProfile: { ...local, id: "startup-default" },
        explicitStartupOverride: false,
      }),
      createRuntime: (profile) => () => ({
        identity: { id: profile.id, label: profile.label, source: "test" },
        async startTransport() {},
        startBackground() {},
        async stop() {},
      }),
    });
    await service.startConfigured();
    expect(provider.manager.status(tmuxFixtureProfile.id).state).toBe(
      "disconnected",
    );
    expect(store.load()).toEqual(initial);
    await service.hosts.reconnect("host-local");
    expect(provider.manager.status(tmuxFixtureProfile.id).state).toBe(
      "disconnected",
    );
    await service.enableRuntime(tmuxFixtureProfile.id, true);
    expect(provider.manager.status(tmuxFixtureProfile.id).state).toBe("ready");
    expect(service.runtimeList().map((row) => row.id)).toEqual([
      "local",
      tmuxFixtureProfile.id,
    ]);
    const saved = store.load()!;
    expect(saved.version).toBe(3);
    expect(saved.profiles[0]).toEqual(local);
    expect(saved.profiles.find(isTmuxProfile)?.enabled).toBe(true);
    await service.enableRuntime(tmuxFixtureProfile.id, false);
    expect(provider.manager.status(tmuxFixtureProfile.id).state).toBe(
      "disconnected",
    );
    expect(store.load()!.profiles.find(isTmuxProfile)?.enabled).toBe(false);
    service.stopSupervision();
  } finally {
    await provider.manager.stopAll();
    await manager.stopAll();
    rmSync(root, { recursive: true, force: true });
  }
});
