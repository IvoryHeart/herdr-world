import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ShipyardCatalog } from "../../../../shared/shipyard";
import { resolveDataPaths } from "../../config/data-paths";
import { SHIPYARD_PATH } from "../../shipyard/http";
import {
  login,
  startTestService,
  testServerConfig,
  testServicePaths,
  type TestService,
} from "./services";

test("test services seal their ports and registry unless peers explicitly share a scratch store", () => {
  const root = mkdtempSync(join(tmpdir(), "service-paths-"));
  try {
    const first = join(root, "first"),
      second = join(root, "second");
    expect(testServicePaths(first).instanceRegistry).toBe(
      join(first, "instances"),
    );
    expect(testServicePaths(second).instanceRegistry).toBe(
      join(second, "instances"),
    );
    expect(testServicePaths(first).root).toBe(first);
    const registry = join(root, "shared-instances");
    for (const path of [first, second]) {
      expect(
        testServicePaths(path, { HERDR_WORLD_INSTANCE_REGISTRY_DIR: registry })
          .instanceRegistry,
      ).toBe(registry);
      expect(testServerConfig(path)).toMatchObject({
        host: "127.0.0.1",
        port: 0,
        socketPath: join(path, "missing-control.sock"),
        clientSocketPath: join(path, "missing-render.sock"),
      });
    }
    // Setting unrelated platform roots never opts a test into discovery sharing.
    const platformRoots = {
      XDG_STATE_HOME: join(root, "state"),
      LOCALAPPDATA: join(root, "local"),
    };
    expect(testServicePaths(first, platformRoots).instanceRegistry).toBe(
      join(first, "instances"),
    );
    expect(testServicePaths(second, platformRoots).instanceRegistry).toBe(
      join(second, "instances"),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test.each(["private", "shared"] as const)(
  "started test services use %s registries without publishing to the default registry",
  async (mode) => {
    const root = mkdtempSync(join(tmpdir(), "service-registry-"));
    const running: TestService[] = [];
    // Even a regression uses scratch state, including the runner's HOME on macOS.
    const platformRoots = {
      XDG_STATE_HOME: join(root, "state"),
      LOCALAPPDATA: join(root, "local"),
    };
    const defaultRegistry = resolveDataPaths(platformRoots).instanceRegistry;
    const sharedRegistry = join(root, "shared-instances");
    const environment =
      mode === "shared"
        ? {
            ...platformRoots,
            HERDR_WORLD_INSTANCE_REGISTRY_DIR: sharedRegistry,
          }
        : platformRoots;
    const registries = ["first", "second"].map((name) =>
      mode === "shared" ? sharedRegistry : join(root, name, "instances"),
    );
    try {
      for (const name of ["first", "second"]) {
        const started = await startTestService(
          join(root, name),
          {},
          environment,
        );
        running.push(started);
        await started.connected;
      }
      for (const [index, started] of running.entries()) {
        const cookie = await login(started.base, "world-service-test-password");
        const response = await fetch(`${started.base}${SHIPYARD_PATH}`, {
          headers: { cookie },
        });
        expect(response.status).toBe(200);
        const catalog = (await response.json()) as ShipyardCatalog;
        const visible = mode === "shared" ? running : [started];
        expect(catalog.instances.items.map((item) => item.port).sort()).toEqual(
          visible.map((item) => Number(new URL(item.base).port)).sort(),
        );
        expect(readdirSync(registries[index]!).sort()).toEqual(
          catalog.instances.items.map((item) => `${item.id}.json`).sort(),
        );
        for (const item of catalog.instances.items)
          expect(
            existsSync(join(defaultRegistry, `${item.id}.json`)),
          ).toBeFalse();
      }
      for (const started of running) await started.service.stop();
      for (const registry of registries)
        expect(readdirSync(registry)).toEqual([]);
    } finally {
      for (const started of running) await started.service.stop();
      rmSync(root, { recursive: true, force: true });
    }
  },
);
