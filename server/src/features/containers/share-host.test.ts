import { expect, test } from "bun:test";
import type { ContainerCoreConnectionProfile } from "../../connections/container-profile";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import type { EngineRun } from "../../containers/engines";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
import { inspectedImage } from "../../containers/testing/docker";
import { createContainers } from "./service";
import { type ShareHostCatalogue, shareHostProfile } from "./share-host";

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
