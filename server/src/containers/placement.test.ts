import { expect, test } from "bun:test";
import type { EngineRun } from "./engines";
import {
  localPlacement,
  PAIR_BOX_IMAGE,
  PlacementError,
  parseContainerList,
} from "./placement";
import type { ShareRunSpec } from "./run-spec";
import { fakeDocker, inspectedImage } from "./testing/docker";

const ID = "a".repeat(64);
const spec = (engine: "docker" | "podman"): ShareRunSpec => ({
  engine,
  name: "herdr-world-share-demo",
  image: PAIR_BOX_IMAGE,
  hostname: "pair-box",
  shareId: "demo",
  workdir: "/workspace",
  mounts: [
    {
      kind: "volume",
      volume: "herdr-world-share-demo",
      target: "/workspace",
      writable: true,
    },
  ],
  users: { access: "shared-account", user: "pair" },
  limits: { memoryMb: 2048, cpus: 2, pids: 512 },
});

const dockerList = [
  JSON.stringify({
    ID: ID.slice(0, 12),
    Names: "herdr-world-share-demo",
    Image: PAIR_BOX_IMAGE,
    State: "running",
    Status: "Up 2 hours",
    Labels: "herdr-world.share=demo,herdr-world.access=shared-account,x=y",
  }),
  JSON.stringify({
    ID: "b".repeat(12),
    Names: "unrelated",
    Image: "alpine",
    State: "running",
    Labels: "",
  }),
].join("\n");
const podmanList = JSON.stringify([
  {
    Id: ID,
    Names: ["herdr-world-share-demo"],
    Image: PAIR_BOX_IMAGE,
    State: "exited",
    Status: "Exited (0) 3 minutes ago",
    Labels: { "herdr-world.share": "demo" },
  },
]);

function fake(
  answers: (
    argv: string[],
  ) => Partial<{ code: number; stdout: string; stderr: string }> | Error,
) {
  const calls: { argv: string[]; timeoutMs: number }[] = [];
  const run: EngineRun = async (argv, timeoutMs) => {
    calls.push({ argv, timeoutMs });
    const answer = answers(argv);
    if (answer instanceof Error) throw answer;
    const stdout = argv[1] === "image" ? inspectedImage() : "";
    return { code: 0, stdout, stderr: "", ...answer };
  };
  return { run, calls };
}
const context = { homeDir: "/home/example" };

test("parses Docker's line-delimited JSON and Podman's array, keeping only labelled containers", () => {
  const docker = parseContainerList("docker", dockerList)!;
  expect(docker).toHaveLength(1);
  expect(docker[0]).toMatchObject({
    engine: "docker",
    name: "herdr-world-share-demo",
    shareId: "demo",
    access: "shared-account",
    state: "running",
    status: "Up 2 hours",
  });
  const podman = parseContainerList("podman", podmanList)!;
  expect(podman[0]).toMatchObject({ id: ID, state: "stopped", access: null });
  expect(parseContainerList("docker", "")).toEqual([]);
  expect(parseContainerList("docker", "not json")).toBeNull();
});

test.each([
  ["docker", dockerList],
  ["podman", podmanList],
] as const)(
  "%s: list uses a fixed filtered argv with a timeout",
  async (engine, out) => {
    const { run, calls } = fake(() => ({ stdout: out }));
    const rows = await localPlacement({ engine, run, context }).list();
    expect(rows.map((row) => row.name)).toEqual(["herdr-world-share-demo"]);
    expect(calls).toEqual([
      {
        argv: [
          engine,
          "ps",
          "-a",
          "--no-trunc",
          "--filter",
          "label=herdr-world.share",
          "--format",
          "json",
        ],
        timeoutMs: expect.any(Number),
      },
    ]);
  },
);

test.each(["docker", "podman"] as const)(
  "%s: start checks the image, drops an earlier host key, then runs the built argv",
  async (engine) => {
    const { run, calls } = fake((argv) =>
      argv[1] === "run" ? { stdout: `${ID}\n` } : {},
    );
    const ref = await localPlacement({ engine, run, context }).start(
      spec(engine),
    );
    expect(ref).toEqual({ engine, id: ID, name: "herdr-world-share-demo" });
    expect(calls[0]!.argv).toEqual([
      engine,
      "image",
      "inspect",
      PAIR_BOX_IMAGE,
    ]);
    expect(calls[1]!.argv).toEqual([
      engine,
      "volume",
      "rm",
      "herdr-world-share-demo.key",
    ]);
    const { argv } = calls[2]!;
    expect(argv.slice(0, 3)).toEqual([engine, "run", "--detach"]);
    expect(argv).toContain("--network=none");
    expect(argv).toContain("--label=herdr-world.share=demo");
    expect(argv.at(-1)).toBe(PAIR_BOX_IMAGE);
    expect(calls).toHaveLength(3);
    for (const call of calls) expect(call.timeoutMs).toBeGreaterThan(0);
  },
);

test("a host key lives exactly as long as its container", async () => {
  const docker = fakeDocker();
  const placement = localPlacement({
    engine: "docker",
    run: docker.run,
    context,
  });
  const key = "herdr-world-share-demo.key";
  const keyed = spec("docker");
  keyed.mounts.push({
    kind: "volume",
    volume: key,
    target: "/etc/herdr-share/login",
    writable: true,
  });
  // One an interrupted removal left behind is never used again.
  docker.world.volumes.add(key);
  await placement.start(keyed);
  const did = () => docker.calls.map((argv) => argv.slice(1, 3).join(" "));
  expect(did().indexOf("volume rm")).toBeLessThan(
    did().indexOf("run --detach"),
  );
  // A second start finds it in use by the container that is still there.
  await expect(placement.start(keyed)).rejects.toThrow("already exists");
  expect(docker.world.volumes.has(key)).toBe(true);
  await placement.stop("herdr-world-share-demo");
  expect(docker.world.volumes.has(key)).toBe(true);
  await placement.destroy("herdr-world-share-demo");
  expect([...docker.world.volumes]).toEqual(["herdr-world-share-demo"]);
});

test("a host key the engine won't remove is said, and no new container gets it", async () => {
  const { run, calls } = fake((argv) =>
    argv[1] === "volume"
      ? { code: 1, stderr: "Error: odd trouble in /home/example/secret" }
      : argv[1] === "ps"
        ? { stdout: dockerList }
        : {},
  );
  const placement = localPlacement({ engine: "docker", run, context });
  await expect(placement.start(spec("docker"))).rejects.toThrow(
    "Docker couldn't make the container a new SSH host key.",
  );
  expect(calls.some(({ argv }) => argv[1] === "run")).toBe(false);
  await expect(placement.destroy("herdr-world-share-demo")).rejects.toThrow(
    "herdr-world-share-demo is removed, but Docker kept its SSH host key; remove the volume herdr-world-share-demo.key before sharing it again.",
  );
});

test("an image an older World built is not run: its login and its network are the old ones", async () => {
  for (const stdout of [inspectedImage("1"), "[{}]", "", "not json"]) {
    const { run, calls } = fake(() => ({ stdout }));
    const placement = localPlacement({ engine: "docker", run, context });
    await expect(placement.start(spec("docker"))).rejects.toThrow(
      "was built by an older World; press Build image",
    );
    expect(calls).toHaveLength(1);
    expect(await placement.hasImage(PAIR_BOX_IMAGE)).toBe(false);
  }
});

test("start with a missing image says so plainly and never runs", async () => {
  const { run, calls } = fake((argv) =>
    argv[1] === "image" ? { code: 1, stderr: "Error: No such image" } : {},
  );
  await expect(
    localPlacement({ engine: "docker", run, context }).start(spec("docker")),
  ).rejects.toThrow("The shared container image isn't built yet;");
  expect(calls).toHaveLength(1);
});

test("a missing image reported by run itself gets the same sentence", async () => {
  const { run } = fake((argv) =>
    argv[1] === "run"
      ? { code: 125, stderr: "Unable to find image 'x' locally" }
      : {},
  );
  await expect(
    localPlacement({ engine: "podman", run, context }).start(spec("podman")),
  ).rejects.toThrow("The shared container image isn't built yet;");
});

test("a stopped engine during the image check says so, not that the image is missing", async () => {
  const { run } = fake((argv) =>
    argv[1] === "image"
      ? { code: 1, stderr: "Cannot connect to the Docker daemon at unix:///x" }
      : {},
  );
  await expect(
    localPlacement({ engine: "docker", run, context }).start(spec("docker")),
  ).rejects.toThrow("Docker isn't running.");
});

test("engine errors become plain sentences without the raw output", async () => {
  const start = (answer: ReturnType<Parameters<typeof fake>[0]>) =>
    localPlacement({
      engine: "docker",
      run: fake((argv) => (argv[1] === "run" ? answer : {})).run,
      context,
    })
      .start(spec("docker"))
      .then(
        () => new PlacementError("started"),
        (error: PlacementError) => error,
      );
  const inUse = await start({
    code: 125,
    stderr:
      "Conflict. The container name is already in use by /home/example/secret",
  });
  expect(inUse.message).toBe("A container for this share already exists.");
  expect(
    (
      await start({
        code: 1,
        stderr: "Cannot connect to the Docker daemon at unix:///x",
      })
    ).message,
  ).toBe("Docker isn't running.");
  const timedOut = await start(new Error("docker timed out after 120000ms"));
  expect(timedOut).toBeInstanceOf(PlacementError);
  expect(timedOut.message).toMatch(/may have started/);
  expect(
    (
      await start(
        Object.assign(new Error("spawn docker ENOENT"), { code: "ENOENT" }),
      )
    ).message,
  ).toBe("Docker isn't installed on this computer.");
  const other = await start({ code: 1, stderr: "token=sk-secret" });
  expect(other.message).toBe("Docker couldn't start the container.");
  expect(other).toBeInstanceOf(PlacementError);
});

test("a refused spec is a plain PlacementError and nothing runs", async () => {
  const { run, calls } = fake(() => ({}));
  const bad = { ...spec("docker"), name: "bad name; rm -rf /" };
  await expect(
    localPlacement({ engine: "docker", run, context }).start(bad),
  ).rejects.toThrow(/container name/);
  await expect(
    localPlacement({ engine: "docker", run, context }).start(spec("podman")),
  ).rejects.toThrow("Docker only");
  expect(calls).toEqual([]);
});

test.each(["docker", "podman"] as const)(
  "%s: stop and destroy act on a labelled container only",
  async (engine) => {
    const { run, calls } = fake((argv) =>
      argv[1] === "ps"
        ? { stdout: engine === "docker" ? dockerList : podmanList }
        : {},
    );
    const placement = localPlacement({ engine, run, context });
    await placement.stop("herdr-world-share-demo");
    await placement.destroy("herdr-world-share-demo");
    expect(
      calls.map((call) => call.argv).filter((argv) => argv[1] !== "ps"),
    ).toEqual([
      [engine, "stop", engine === "docker" ? ID.slice(0, 12) : ID],
      [engine, "rm", "--force", engine === "docker" ? ID.slice(0, 12) : ID],
      // Its host key goes with its container; the workspace stays.
      [engine, "volume", "rm", "herdr-world-share-demo.key"],
    ]);
    for (const bad of ["unrelated", "--all", "x; reboot", ID.slice(0, 12)]) {
      calls.length = 0;
      await expect(placement.stop(bad)).rejects.toThrow(
        "That container isn't one of World's shared containers.",
      );
      await expect(placement.destroy(bad)).rejects.toThrow(PlacementError);
      expect(calls.every((call) => call.argv[1] === "ps")).toBe(true);
    }
  },
);

test.each(["docker", "podman"] as const)(
  "%s: a confirmation for a container that was removed and made again under the same name acts on nothing",
  async (engine) => {
    const { run, calls } = fake((argv) =>
      argv[1] === "ps"
        ? { stdout: engine === "docker" ? dockerList : podmanList }
        : { stdout: ID.slice(0, 12) },
    );
    const placement = localPlacement({ engine, run, context });
    // The person saw the container with another id; the engine lists this
    // one under that name now.
    const old = "c".repeat(12);
    const specFor = () => spec(engine);
    for (const act of [
      () => placement.stop("herdr-world-share-demo", old),
      () => placement.destroy("herdr-world-share-demo", old),
      () => placement.startAgain("herdr-world-share-demo", specFor, old),
    ])
      await expect(act()).rejects.toThrow(
        "removed and made again since you looked",
      );
    expect(calls.every((call) => call.argv[1] === "ps")).toBe(true);
    // The id the person saw (a prefix of Podman's full id, as Docker's short
    // one is of its own) is the same container.
    calls.length = 0;
    await placement.stop("herdr-world-share-demo", ID.slice(0, 12));
    expect(calls.at(-1)?.argv[1]).toBe("stop");
  },
);

test("a failed stop is a plain sentence", async () => {
  const { run } = fake((argv) =>
    argv[1] === "ps"
      ? { stdout: dockerList }
      : argv[1] === "stop"
        ? { code: 1, stderr: "boom" }
        : {},
  );
  await expect(
    localPlacement({ engine: "docker", run, context }).stop(
      "herdr-world-share-demo",
    ),
  ).rejects.toThrow("Docker couldn't stop the container.");
});

test("available reports the engine's own reason when it isn't ready", async () => {
  const stopped = fake(() => ({ code: 1 }));
  const result = await localPlacement({
    engine: "docker",
    run: stopped.run,
    context,
  }).available();
  expect(result.ok).toBe(false);
  const ready = fake((argv) =>
    argv[1] === "info"
      ? {
          stdout: JSON.stringify({
            ServerVersion: "27.0.0",
            SecurityOptions: [],
          }),
        }
      : {},
  );
  expect(
    await localPlacement({
      engine: "docker",
      run: ready.run,
      context,
    }).available(),
  ).toEqual({ ok: true });
});
