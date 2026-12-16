import { expect, test } from "bun:test";
import type { ContainerCoreConnectionProfile } from "../../connections/container-profile";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import type { EngineRun } from "../../containers/engines";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
import { inspectedImage } from "../../containers/testing/docker";
import { createContainers } from "./service";
import {
  addShareHost,
  removeShareHost,
  type ShareHostCatalogue,
  shareHostProfile,
} from "./share-host";

const LOGIN =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01 pat@example";
const start = {
  share_id: "demo",
  engine: "docker",
  access: "shared-account",
  logins: [LOGIN],
};
const NAME = "herdr-world-share-demo";

/** A Docker that starts, lists and removes one share container. */
function engine(): EngineRun {
  const id = "d".repeat(64);
  return async (argv) => {
    if (argv[1] === "info")
      return {
        code: 0,
        stdout: JSON.stringify({
          ServerVersion: "27.0.0",
          SecurityOptions: [],
        }),
        stderr: "",
      };
    if (argv[1] === "image")
      return { code: 0, stdout: inspectedImage(), stderr: "" };
    if (argv[1] === "run") return { code: 0, stdout: id, stderr: "" };
    if (argv[1] === "ps")
      return {
        code: 0,
        stdout: JSON.stringify({
          ID: id,
          Names: NAME,
          Labels: "herdr-world.share=demo,herdr-world.access=shared-account",
          Image: PAIR_BOX_IMAGE,
          State: "running",
          Status: "Up",
        }),
        stderr: "",
      };
    return { code: 0, stdout: "", stderr: "" };
  };
}

/** The profile service's create, connect and remove, recorded. */
function catalogue(failCreate = false) {
  const profiles: PublicCoreConnectionProfile[] = [];
  const calls: string[] = [];
  const hosts: ShareHostCatalogue = {
    coreList: () => profiles,
    create: async (profile: ContainerCoreConnectionProfile) => {
      calls.push(`create ${profile.id}`);
      if (failCreate) throw new Error("registry is read only");
      profiles.push({
        ...profile,
        core_session: "default",
        core_state_dir: "/workspace/state/herdr-core/default",
        read_only: false,
      });
    },
    connect: async (id) => {
      calls.push(`connect ${id}`);
    },
    remove: async (id) => {
      calls.push(`remove ${id}`);
      profiles.splice(
        profiles.findIndex((profile) => profile.id === id),
        1,
      );
    },
  };
  return { hosts, profiles, calls };
}

test("a started container's core is added as a host with its engine, share id and access mode", async () => {
  const { hosts, profiles, calls } = catalogue();
  const containers = createContainers({
    run: engine(),
    homeDir: "/home/example",
    hosts,
  });
  expect(
    await containers.handle("world.containers.start", start),
  ).toMatchObject({
    container: { name: NAME, state: "running" },
    connection_id: "share-docker-demo",
  });
  expect(calls).toEqual(["create share-docker-demo"]);
  expect(profiles).toEqual([
    {
      id: "share-docker-demo",
      label: "Shared container demo (Docker)",
      type: "container",
      runtime: "herdr-core",
      container_engine: "docker",
      share_id: "demo",
      // The access mode it started with, as its `herdr-world.access` label.
      share_access: "shared-account",
      // The container it was added for: every command names it.
      container_id: "d".repeat(64),
      auto_connect: true,
      core_session: "default",
      core_state_dir: "/workspace/state/herdr-core/default",
      read_only: false,
    },
  ]);
});

test("a stop keeps the host (it goes offline); a start with a host already there connects it", async () => {
  const { hosts, profiles, calls } = catalogue();
  const containers = createContainers({
    run: engine(),
    homeDir: "/home/example",
    hosts,
  });
  await containers.handle("world.containers.start", start);
  await containers.handle("world.containers.stop", {
    engine: "docker",
    name: NAME,
    id: "d".repeat(64),
  });
  expect(profiles.map(({ id }) => id)).toEqual(["share-docker-demo"]);
  await containers.handle("world.containers.start", start);
  expect(calls).toEqual([
    "create share-docker-demo",
    "connect share-docker-demo",
  ]);
});

test("a destroy removes only that container's host", async () => {
  const { hosts, profiles, calls } = catalogue();
  profiles.push({
    ...shareHostProfile("podman", "demo", "shared-account"),
    core_session: "default",
    core_state_dir: "/workspace/state/herdr-core/default",
    read_only: false,
  });
  const containers = createContainers({
    run: engine(),
    homeDir: "/home/example",
    hosts,
  });
  await containers.handle("world.containers.start", start);
  await containers.handle("world.containers.destroy", {
    engine: "docker",
    name: NAME,
    id: "d".repeat(64),
  });
  expect(calls).toEqual([
    "create share-docker-demo",
    "remove share-docker-demo",
  ]);
  // The same share on Podman is another container and another host.
  expect(profiles.map(({ id }) => id)).toEqual(["share-podman-demo"]);
});

test("a host World couldn't add is one plain sentence, and the container is left running", async () => {
  const { hosts, calls } = catalogue(true);
  const seen: string[] = [];
  const run = engine();
  const containers = createContainers({
    run: async (argv, timeoutMs) => {
      seen.push(argv[1]!);
      return run(argv, timeoutMs);
    },
    homeDir: "/home/example",
    hosts,
  });
  await expect(
    containers.handle("world.containers.start", start),
  ).rejects.toThrow(`${NAME} is running, but World couldn't add it as a host`);
  expect(calls).toEqual(["create share-docker-demo"]);
  expect(seen).not.toContain("rm");
  expect(seen).not.toContain("stop");
});

test("a refused start adds no host", async () => {
  const { hosts, calls } = catalogue();
  const containers = createContainers({
    run: async () => ({ code: 1, stdout: "", stderr: "Cannot connect" }),
    homeDir: "/home/example",
    hosts,
  });
  await expect(
    containers.handle("world.containers.start", start),
  ).rejects.toThrow();
  expect(calls).toEqual([]);
});

/** A Docker whose container under NAME the test replaces at a chosen moment. */
function replaceable() {
  const listed = { id: "d".repeat(64) };
  const hooks: { onRm?: () => void; onPs?: (count: number) => void } = {};
  let ps = 0;
  const base = engine();
  const run: EngineRun = async (argv, timeoutMs) => {
    if (argv[1] === "rm") hooks.onRm?.();
    if (argv[1] === "ps") {
      ps += 1;
      hooks.onPs?.(ps);
      return {
        code: 0,
        stdout: JSON.stringify({
          ID: listed.id,
          Names: NAME,
          Labels: "herdr-world.share=demo,herdr-world.access=shared-account",
          Image: PAIR_BOX_IMAGE,
          State: "running",
          Status: "Up",
        }),
        stderr: "",
      };
    }
    return base(argv, timeoutMs);
  };
  return { run, listed, hooks };
}

test("an old Start whose container was made again before its host was added neither attaches nor replaces the new one's host", async () => {
  const { hosts, profiles, calls } = catalogue();
  // The replacement is World's host already.
  profiles.push({
    ...shareHostProfile("docker", "demo", "shared-account", "e".repeat(64)),
    core_session: "default",
    core_state_dir: "/workspace/state/herdr-core/default",
    read_only: false,
  });
  const docker = replaceable();
  // The read-back lists the old start's container; by the check just before
  // the catalogue changes, it has been made again.
  docker.hooks.onPs = (count) => {
    if (count === 2) docker.listed.id = "e".repeat(64);
  };
  const containers = createContainers({
    run: docker.run,
    homeDir: "/home/example",
    hosts,
  });
  await expect(
    containers.handle("world.containers.start", start),
  ).rejects.toThrow("removed and made again while it started");
  expect(calls).toEqual([]);
  expect(
    profiles.map((profile) =>
      profile.type === "container" ? profile.container_id : null,
    ),
  ).toEqual(["e".repeat(64)]);
});

test("an old Remove that resumes after the container was made again leaves the new one's host", async () => {
  const { hosts, profiles, calls } = catalogue();
  const docker = replaceable();
  const containers = createContainers({
    run: docker.run,
    homeDir: "/home/example",
    hosts,
  });
  await containers.handle("world.containers.start", start);
  // Between the engine's removal and the profile cleanup, the share is made
  // again and its host added for the new container.
  docker.hooks.onRm = () => {
    const [host] = profiles;
    if (host?.type === "container") host.container_id = "e".repeat(64);
  };
  await containers.handle("world.containers.destroy", {
    engine: "docker",
    name: NAME,
    id: "d".repeat(64),
  });
  expect(calls).toEqual(["create share-docker-demo"]);
  expect(profiles.map(({ id }) => id)).toEqual(["share-docker-demo"]);
});

test("the host of the started container is kept, a stale one replaced, and removal names its own container only", async () => {
  const { hosts, profiles, calls } = catalogue();
  const id = "d".repeat(64);
  const current = { id, current: async () => true };
  // A profile saved before the id was kept is replaced by one that has it.
  profiles.push({
    ...shareHostProfile("docker", "demo", "shared-account"),
    core_session: "default",
    core_state_dir: "/workspace/state/herdr-core/default",
    read_only: false,
  });
  await addShareHost(hosts, "docker", "demo", "shared-account", current);
  // The same container started again: its host is connected.
  await addShareHost(hosts, "docker", "demo", "shared-account", current);
  expect(calls).toEqual([
    "remove share-docker-demo",
    "create share-docker-demo",
    "connect share-docker-demo",
  ]);
  await removeShareHost(hosts, "docker", NAME, "e".repeat(64));
  expect(profiles).toHaveLength(1);
  await removeShareHost(hosts, "docker", NAME, id);
  expect(profiles).toHaveLength(0);
});
