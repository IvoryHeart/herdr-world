/** A stopped share container is started again as it was made, or not at all (openspec share-world, D11). */
import { expect, test } from "bun:test";
import { fakeDocker } from "../../containers/testing/docker";
import { createShareLogins } from "../../share/login/logins";
import {
  acceptedShare,
  DEV_B,
  memoryShares,
  SHARE_UID,
} from "../../share/peer/testing/shares";
import { fakeScheduler } from "../../share/testing/container";
import { LOGIN_KEY, OTHER_LOGIN_KEY } from "../../share/testing/keys";
import { createContainers } from "./service";

const NAME = "herdr-world-share-demo";
const share = {
  share_id: "demo",
  engine: "docker",
  access: "shared-account",
  logins: [LOGIN_KEY],
  memory_mb: 1024,
};

async function stoppedShare(
  options: {
    /** How the container was started. */
    network?: "none" | "internet";
    /** What its active share says now; none names it without one. */
    shareSays?: () => "none" | "internet" | null;
  } = {},
) {
  const docker = fakeDocker();
  const containers = createContainers({
    run: docker.run,
    homeDir: "/home/example",
    ...(options.shareSays
      ? { networkFor: () => options.shareSays?.() ?? null }
      : {}),
  });
  const { container } = (await containers.handle("world.containers.start", {
    ...share,
    ...(options.network ? { network: options.network } : {}),
  })) as { container: { id: string } };
  await containers.handle("world.containers.stop", {
    engine: "docker",
    name: NAME,
    id: container.id,
  });
  docker.calls.length = 0;
  const again = () =>
    containers.handle("world.containers.start_again", {
      engine: "docker",
      name: NAME,
      id: container.id,
    });
  /** What World asked the engine to change. */
  const changes = () =>
    docker.calls.filter(([, verb]) =>
      ["run", "start", "rm", "update", "create"].includes(verb ?? ""),
    );
  return { docker, containers, again, changes };
}

test("a stopped container starts again as the same container, with the limits and keys it has", async () => {
  const { again, changes } = await stoppedShare();
  expect(await again()).toMatchObject({
    container: { name: NAME, state: "running" },
  });
  expect(changes()).toEqual([["docker", "start", "1".repeat(64)]]);
});

test("sharing the same name with the same choices starts the stopped container; other choices are refused", async () => {
  const { containers, changes } = await stoppedShare();
  for (const other of [
    { ...share, logins: [OTHER_LOGIN_KEY] },
    { ...share, memory_mb: 2048 },
  ])
    await expect(
      containers.handle("world.containers.start", other),
    ).rejects.toThrow("Press Start on it");
  expect(changes().some(([, verb]) => verb === "start")).toBe(false);
  expect(
    await containers.handle("world.containers.start", share),
  ).toMatchObject({ container: { name: NAME, state: "running" } });
  expect(changes().at(-1)).toEqual(["docker", "start", "1".repeat(64)]);
  // One that runs is neither replaced nor started again.
  await expect(
    containers.handle("world.containers.start", share),
  ).rejects.toThrow("A container for this share already exists.");
});

type Edit = Parameters<ReturnType<typeof fakeDocker>["change"]>[1];
const host =
  (patch: Record<string, unknown>): Edit =>
  (container) => {
    Object.assign(container.HostConfig, patch);
  };
const config =
  (patch: Record<string, unknown>): Edit =>
  (container) => {
    Object.assign(container.Config, patch);
  };

test.each<[string, Edit]>([
  ["privileged", host({ Privileged: true })],
  ["a capability added", host({ CapAdd: ["SYS_ADMIN"] })],
  ["capabilities kept", host({ CapDrop: [] })],
  ["new privileges allowed", host({ SecurityOpt: [] })],
  [
    "no seccomp",
    host({ SecurityOpt: ["no-new-privileges", "seccomp=unconfined"] }),
  ],
  ["system paths unmasked", host({ MaskedPaths: [] })],
  ["a writable root", host({ ReadonlyRootfs: false })],
  ["another user", config({ User: "0:0" })],
  ["another program", config({ Entrypoint: ["/bin/sh"] })],
  ["another image", config({ Image: "alpine" })],
  ["the host's network", host({ NetworkMode: "host" })],
  ["a privilege less than its login needs", host({ CapAdd: ["CAP_SETUID"] })],
  [
    "its host key in the workspace",
    (container) => {
      container.Mounts = container.Mounts.filter(
        ({ Name }) => Name !== "herdr-world-share-demo.key",
      );
    },
  ],
  ["the host's processes", host({ PidMode: "host" })],
  ["the host's memory", host({ IpcMode: "host" })],
  ["a published port", host({ PortBindings: { "2222/tcp": [{}] } })],
  ["a device", host({ Devices: [{ PathOnHost: "/dev/kvm" }] })],
  ["a restart policy", host({ RestartPolicy: { Name: "always" } })],
  ["no process limit", host({ PidsLimit: 0 })],
  ["no memory limit", host({ Memory: 0 })],
  ["swap beyond the limit", host({ MemorySwap: -1 })],
  ["an endless log", host({ LogConfig: { Type: "json-file", Config: {} } })],
  [
    "a wider temporary folder",
    host({ Tmpfs: { "/tmp": "rw,size=64m", "/run": "rw" } }),
  ],
  [
    "a host folder",
    (container) => {
      container.Mounts.push({
        Type: "bind",
        Source: "/home/example",
        Destination: "/mnt",
        RW: true,
      });
    },
  ],
  [
    "a saved login uncovered",
    (container) => {
      container.Mounts = container.Mounts.filter(({ Type }) => Type !== "bind");
    },
  ],
  [
    "labels of another share",
    config({
      Labels: {
        "herdr-world.share": "other",
        "herdr-world.access": "shared-account",
      },
    }),
  ],
  ["no login keys", config({ Env: ["HERDR_SHARE_ACCESS=shared-account"] })],
])("a stopped container with %s is not started", async (_what, edit) => {
  const { docker, again, changes } = await stoppedShare();
  docker.change(NAME, edit);
  await expect(again()).rejects.toThrow("World doesn't start it");
  expect(changes()).toEqual([]);
});

test("a container an older World made with an open network is refused, and what to do is said", async () => {
  const { docker, again, changes } = await stoppedShare();
  docker.change(NAME, (container) => {
    // As World made them before: another network, login and key place too.
    container.HostConfig.NetworkMode = "herdr-world-share-demo-net";
    container.HostConfig.CapAdd = null;
  });
  const refused = await again().catch((error: Error) => error.message);
  expect(refused).toContain("its network");
  expect(refused).toContain("Remove it and share again; its workspace is kept");
  expect(changes()).toEqual([]);
});

test("a running container and one that isn't World's are refused", async () => {
  const { containers, again, changes } = await stoppedShare();
  await again();
  await expect(again()).rejects.toThrow(`${NAME} isn't stopped.`);
  await expect(
    containers.handle("world.containers.start_again", {
      engine: "docker",
      name: "unrelated",
      id: "f".repeat(64),
    }),
  ).rejects.toThrow("isn't one of World's");
  expect(changes()).toHaveLength(1);
});

test("a person's login key, which the stopped container forgot, is put back by their next login", async () => {
  const { again } = await stoppedShare();
  const shares = memoryShares(acceptedShare({ loginKey: LOGIN_KEY }));
  const share = shares.get(SHARE_UID);
  if (!share) throw new Error("no share");
  /** The lines World added to the key file on the container's `/run`. */
  const keys = new Set<string>();
  const logins = createShareLogins({
    start: () => {
      throw new Error("no login starts here");
    },
    run: async (_argv, { input = "" }) => {
      keys.add(input.trim());
      return { code: 0, stdout: "", stderr: "" };
    },
    held: () => false,
    scheduler: fakeScheduler(),
    now: () => 0,
    log: () => {},
  });
  const login = async () =>
    (
      await logins.prepare({
        caller: { endpoint: DEV_B },
        current: () => share,
      })
    ).cancel();
  const line = `${LOGIN_KEY} herdr-world-${SHARE_UID}`;
  await login();
  expect([...keys]).toEqual([line]);
  // Stopping empties `/run`; the start script writes only the sharer's keys.
  keys.clear();
  await again();
  await login();
  expect([...keys]).toEqual([line]);
});

/** The run command's network settings: its label and the proxy it names. */
const networkOf = (argv: readonly string[]) =>
  argv.filter(
    (arg) => arg.includes("herdr-world.network") || /_PROXY=/i.test(arg),
  );

test("a container started with internet access starts again with it, as itself", async () => {
  const { again, changes } = await stoppedShare({ network: "internet" });
  await again();
  expect(changes()).toEqual([["docker", "start", "1".repeat(64)]]);
});

test.each([
  ["internet", "none"],
  ["none", "internet"],
] as const)(
  "started with %s, a share that now says %s makes it again with that: never reused, workspace and host key kept",
  async (started, now) => {
    const { docker, again, changes } = await stoppedShare({
      network: started,
      shareSays: () => now,
    });
    expect(await again()).toMatchObject({
      container: { name: NAME, state: "running" },
    });
    const [removed, made, ...rest] = changes();
    expect(removed).toEqual(["docker", "rm", "1".repeat(64)]);
    expect(made?.[1]).toBe("run");
    expect(rest).toEqual([]);
    expect(networkOf(made ?? []).length > 0).toBe(now === "internet");
    expect(made).toContain("--network=none");
    // The host key's volume stays: the person it is shared with keeps their pin.
    expect(
      docker.calls.filter(
        ([, verb, what]) =>
          verb === "volume" && what !== "ls" && what !== "inspect",
      ),
    ).toEqual([]);
    expect(docker.world.volumes.has(`${NAME}.key`)).toBe(true);
  },
);

test("a container whose network and anything else differ is refused, not made again", async () => {
  const { docker, again, changes } = await stoppedShare({
    network: "internet",
    shareSays: () => "none",
  });
  docker.change(NAME, host({ Memory: 0 }));
  await expect(again()).rejects.toThrow("World doesn't start it");
  expect(changes()).toEqual([]);
});

test("sharing the same name with the other network is refused, naming the network", async () => {
  const { containers, changes } = await stoppedShare({ network: "internet" });
  const refused = await containers
    .handle("world.containers.start", share)
    .catch((error: Error) => error.message);
  expect(refused).toContain("its network setting differs");
  // Only the new container's `run`, which its name refused: nothing started or removed.
  expect(changes().map(([, verb]) => verb)).toEqual(["run"]);
});

test.each([
  ["no size", undefined],
  ["unlimited", "0B"],
  ["no limit at all", "-1"],
  ["a much larger limit", "2GB"],
  ["a slightly larger limit", "25MB"],
  ["a size in no unit World knows", "20 parsecs"],
  ["a word", "big"],
])(
  "a stopped Podman container whose log limit is %s is not started",
  async (_what, size) => {
    const podman = fakeDocker({ engine: "podman" });
    const containers = createContainers({
      run: podman.run,
      homeDir: "/home/example",
    });
    const { container } = (await containers.handle("world.containers.start", {
      ...share,
      engine: "podman",
    })) as { container: { id: string } };
    const target = { engine: "podman", name: NAME, id: container.id };
    await containers.handle("world.containers.stop", target);
    podman.change(NAME, (made) => {
      made.HostConfig.LogConfig = {
        Type: "k8s-file",
        ...(size === undefined ? {} : { Size: size }),
      };
    });
    podman.calls.length = 0;
    await expect(
      containers.handle("world.containers.start_again", target),
    ).rejects.toThrow("its log limit differs");
    expect(podman.calls.some(([, verb]) => verb === "start")).toBe(false);
  },
);

test("a stopped Podman container with its usual log limit, in any way Podman prints it, starts again", async () => {
  for (const size of ["20MB", "19.07MiB", "20m", "20000000"]) {
    const podman = fakeDocker({ engine: "podman" });
    podman.world.podmanLogSize = size;
    const containers = createContainers({
      run: podman.run,
      homeDir: "/home/example",
    });
    const { container } = (await containers.handle("world.containers.start", {
      ...share,
      engine: "podman",
    })) as { container: { id: string } };
    const target = { engine: "podman", name: NAME, id: container.id };
    await containers.handle("world.containers.stop", target);
    expect(
      await containers.handle("world.containers.start_again", target),
    ).toMatchObject({ container: { name: NAME, state: "running" } });
  }
});
