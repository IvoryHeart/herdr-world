import { expect, test } from "bun:test";
import { Value } from "typebox/value";
import type { EngineRun } from "../../containers/engines";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
import { fakeDocker, inspectedImage } from "../../containers/testing/docker";
import { admitVerb, VerbRefusal } from "../../verbs/admission";
import { ACTORS, type Admission } from "../../verbs/types";
import { createContainers, shareSpec } from "./service";
import { containersVerbs } from "./verbs";

const verb = (name: string) => containersVerbs.find((v) => v.name === name)!;
const admission = (
  actor: Admission["actor"],
  browserConfirmed?: boolean,
): Admission => ({
  actor,
  authorized: () => true,
  capabilities: () => new Set(["world"]),
  preconditions: () => true,
  browserConfirmed,
});
const LOGIN =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01 pat@example";
const startParams = {
  share_id: "demo",
  engine: "docker",
  access: "shared-account",
  logins: [LOGIN],
};
const acted = { user_action: true };
/** The pair-box account's home. */
const ACCOUNT_HOME = "/workspace/home";

test("list is allowed for the browser; start and stop need the person's action, destroy also a yes; no other actor is admitted", () => {
  expect(verb("world.containers.list").policy.browser).toBe("allow");
  admitVerb(verb("world.containers.list"), {}, admission("browser"));
  for (const [name, params] of [
    ["world.containers.start", startParams],
    [
      "world.containers.stop",
      { engine: "docker", name: "herdr-world-share-demo", id: "c".repeat(64) },
    ],
    [
      "world.containers.destroy",
      { engine: "podman", name: "herdr-world-share-demo", id: "c".repeat(64) },
    ],
  ] as const) {
    expect(verb(name).policy.browser).toBe("acknowledge");
    expect(() => admitVerb(verb(name), params, admission("browser"))).toThrow(
      "--user-action",
    );
    const full =
      name === "world.containers.destroy"
        ? { ...params, ...acted, confirmed: true }
        : { ...params, ...acted };
    if (name === "world.containers.destroy")
      expect(() =>
        admitVerb(verb(name), { ...params, ...acted }, admission("browser")),
      ).toThrow("--yes");
    admitVerb(verb(name), full, admission("browser"));
  }
  for (const v of containersVerbs)
    for (const actor of ACTORS.filter((a) => a !== "browser"))
      expect(() => admitVerb(v, {}, admission(actor, true))).toThrow(
        VerbRefusal,
      );
});

test("start input rejects unknown engines, bad share ids and limits outside the fixed bounds", () => {
  const check = (extra: object) =>
    Value.Check(verb("world.containers.start").input, {
      ...startParams,
      ...extra,
    });
  expect(check({})).toBe(true);
  expect(check({ engine: "lxc" })).toBe(false);
  expect(check({ share_id: "Bad Id; x" })).toBe(false);
  expect(check({ memory_mb: 1 })).toBe(false);
  expect(check({ memory_mb: 10_000_000 })).toBe(false);
  expect(check({ cpus: 64 })).toBe(false);
  expect(check({ pids: 5 })).toBe(false);
  expect(check({ memory_mb: 1024.5 })).toBe(false);
  // Extra keys only: none at all is a share World alone logs in to.
  expect(check({ logins: [] })).toBe(true);
  expect(check({ logins: undefined })).toBe(true);
  expect(check({ logins: Array(9).fill(LOGIN) })).toBe(false);
  // The engine the person saw is always named (R3-12).
  expect(check({ engine: undefined })).toBe(false);
  expect(check({ access: "root" })).toBe(false);
});

test("the spec is fixed server-side: hardened volumes and a share-named workspace", () => {
  const spec = shareSpec(startParams, "docker");
  expect(spec).toMatchObject({
    image: PAIR_BOX_IMAGE,
    logins: [LOGIN],
    users: { access: "shared-account", user: "box" },
    // A login saved by hand in the container is never kept (D5).
    maskFiles: [`${ACCOUNT_HOME}/.claude/.credentials.json`],
    name: "herdr-world-share-demo",
    workdir: "/workspace",
    // The host key's volume is its own, over a folder only root may open.
    mounts: [
      { kind: "volume", volume: "herdr-world-share-demo" },
      {
        kind: "volume",
        volume: "herdr-world-share-demo.key",
        target: "/etc/herdr-share/login",
      },
    ],
    limits: { memoryMb: 2048, cpus: 2, pids: 512 },
  });
});

test("per-person access is refused until its broker exists", () => {
  expect(() =>
    shareSpec({ ...startParams, access: "per-person" }, "docker"),
  ).toThrow("Per-person access isn't available yet");
});

test("a browser call that doesn't name the engine and the full id it saw is refused before anything runs", async () => {
  const id = "a".repeat(64);
  const named = { engine: "docker", name: "herdr-world-share-demo", id };
  for (const method of [
    "world.containers.start_again",
    "world.containers.stop",
    "world.containers.destroy",
  ]) {
    const full = { ...named, ...acted, confirmed: true };
    admitVerb(verb(method), full, admission("browser"));
    for (const missing of ["engine", "id"]) {
      const rest: Record<string, unknown> = { ...full };
      delete rest[missing];
      expect(() => admitVerb(verb(method), rest, admission("browser"))).toThrow(
        VerbRefusal,
      );
    }
    // A short id is not the one World published.
    expect(() =>
      admitVerb(
        verb(method),
        { ...full, id: id.slice(0, 12) },
        admission("browser"),
      ),
    ).toThrow(VerbRefusal);
  }
  for (const method of [
    "world.containers.copy_in",
    "world.containers.push_preview",
    "world.containers.pull_preview",
  ])
    expect(Value.Check(verb(method).input, { engine: "docker" })).toBe(false);
  const unnamed: Record<string, unknown> = { ...startParams };
  delete unnamed.engine;
  expect(() =>
    admitVerb(
      verb("world.containers.start"),
      { ...unnamed, ...acted },
      admission("browser"),
    ),
  ).toThrow(VerbRefusal);
  // The service's own browser handler refuses the same, and calls no engine.
  const seen: string[][] = [];
  const containers = createContainers({
    homeDir: "/home/example",
    run: async (argv) => {
      seen.push(argv);
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  const replies: unknown[] = [];
  for (const [method, params] of [
    ["world.containers.stop", { engine: "docker", name: named.name }],
    ["world.containers.destroy", { name: named.name, id }],
    ["world.containers.start", unnamed],
  ] as const)
    await containers.rpc({
      id: 1,
      method,
      params,
      sendReply: (reply: unknown) => replies.push(reply),
      sendError: (_code: string, error: Error) => replies.push(error.message),
    } as unknown as Parameters<typeof containers.rpc>[0]);
  expect(replies).toEqual([
    "Name the container by the engine's full id; look at the list again.",
    "Name the engine: Docker or Podman.",
    "Name the engine: Docker or Podman.",
  ]);
  expect(seen).toEqual([]);
});

test("Start uses the engine the dialog showed, whatever World's default is now; one that isn't available starts nothing", async () => {
  const docker = fakeDocker();
  const seen: string[][] = [];
  const containers = createContainers({
    homeDir: "/home/example",
    run: async (argv, timeoutMs) => {
      seen.push(argv);
      // Podman isn't installed here: its own sentence, nothing started.
      return docker.run(argv, timeoutMs);
    },
  });
  await expect(
    containers.handle("world.containers.start", {
      ...startParams,
      engine: "podman",
    }),
  ).rejects.toThrow("Podman");
  const changes = (verb: string) =>
    ["run", "start", "rm", "stop", "create"].includes(verb);
  expect(seen.some((argv) => changes(argv[1] ?? ""))).toBe(false);
  expect(
    seen
      .filter((argv) => argv[0] === "docker")
      .every((argv) =>
        ["info", "ps", "volume", "image"].includes(argv[1] ?? ""),
      ),
  ).toBe(true);
  // Docker named, Docker used: the default never enters into it.
  expect(
    await containers.handle("world.containers.start", startParams),
  ).toMatchObject({ container: { engine: "docker", state: "running" } });
  expect(
    seen.filter((argv) => argv[1] === "run").map((argv) => argv[0]),
  ).toEqual(["docker"]);
});

/** Docker as `fakeDocker`; Podman answers only when the test opens its gate. */
function slowPodman() {
  const docker = fakeDocker();
  let open = Promise.withResolvers<void>();
  const published: string[] = [];
  const run: EngineRun = async (argv, timeoutMs) => {
    if (argv[0] !== "podman") return docker.run(argv, timeoutMs);
    await open.promise;
    return { code: 1, stdout: "", stderr: "Cannot connect to Podman" };
  };
  return {
    docker,
    run,
    published,
    release() {
      open.resolve();
    },
    close() {
      open = Promise.withResolvers<void>();
    },
  };
}

test("Stop answers at once while another engine is slow, and World publishes it stopped after", async () => {
  const engines = slowPodman();
  engines.release();
  const containers = createContainers({
    homeDir: "/home/example",
    run: engines.run,
  });
  const { container } = (await containers.handle(
    "world.containers.start",
    startParams,
  )) as { container: { id: string; name: string } };
  await containers.handle("world.containers.list", {});
  expect(containers.inventory.published()?.containers[0]?.state).toBe(
    "running",
  );
  engines.close();
  // Podman now hangs: the Stop reply doesn't wait for its probe.
  await containers.handle("world.containers.stop", {
    engine: "docker",
    name: container.name,
    id: container.id,
  });
  expect(engines.docker.calls.some(([, v]) => v === "stop")).toBe(true);
  expect(containers.inventory.published()?.containers[0]?.state).toBe(
    "running",
  );
  engines.release();
  await containers.handle("world.containers.list", {});
  expect(containers.inventory.published()?.containers[0]?.state).toBe(
    "stopped",
  );
});

test("a list that read running and stalled never brings back running after Stop published stopped", async () => {
  const engines = slowPodman();
  engines.release();
  const states: string[] = [];
  let containers: ReturnType<typeof createContainers> | null = null;
  containers = createContainers({
    homeDir: "/home/example",
    run: engines.run,
    publish: () =>
      states.push(
        containers?.inventory.published()?.containers[0]?.state ?? "",
      ),
  });
  const { container } = (await containers.handle(
    "world.containers.start",
    startParams,
  )) as { container: { id: string; name: string } };
  await containers.handle("world.containers.list", {});
  engines.close();
  // The old list reads Docker (running) and stalls at Podman's probe.
  const oldList = containers.handle("world.containers.list", {});
  await Promise.resolve();
  await containers.handle("world.containers.stop", {
    engine: "docker",
    name: container.name,
    id: container.id,
  });
  engines.release();
  await oldList;
  await containers.handle("world.containers.list", {});
  expect(states.at(-1)).toBe("stopped");
  // Once stopped was published, running never came back.
  expect(states.slice(states.indexOf("stopped"))).not.toContain("running");
});

test("the handlers drive the placement through the injected engine run", async () => {
  const id = "c".repeat(64);
  const seen: string[][] = [];
  const run: EngineRun = async (argv) => {
    seen.push(argv);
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
    if (argv[1] === "ps") return { code: 0, stdout: psLine(state), stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
  let state = "running";
  const psLine = (current: string) =>
    JSON.stringify({
      ID: id,
      Names: "herdr-world-share-demo",
      Labels: "herdr-world.share=demo,herdr-world.access=shared-account",
      Image: PAIR_BOX_IMAGE,
      State: current,
      Status: current,
    });
  const containers = createContainers({ run, homeDir: "/home/example" });
  expect(
    await containers.handle("world.containers.start", startParams),
  ).toMatchObject({
    container: {
      engine: "docker",
      id,
      name: "herdr-world-share-demo",
      state: "running",
    },
  });
  // `run --detach` answers with an id even when the container exits at once.
  state = "exited";
  await expect(
    containers.handle("world.containers.start", startParams),
  ).rejects.toThrow("stopped right after it started");
  expect(seen.some((argv) => argv[1] === "run")).toBe(true);
  const failing = createContainers({
    run: async () => ({ code: 1, stdout: "", stderr: "x" }),
    homeDir: "/home/example",
  });
  await expect(
    failing.handle("world.containers.start", startParams),
  ).rejects.toThrow(/Docker/);
  await failing.handle("world.containers.list", {});
  expect(failing.inventory.published()).toMatchObject({
    containers: [],
    unavailable: [{ engine: "docker" }, { engine: "podman" }],
  });
});

test("a container an active share names can't be removed until the share is revoked", async () => {
  const seen: string[] = [];
  const shared = new Map([
    ["docker herdr-world-share-demo", "dev-b@example.test"],
  ]);
  const containers = createContainers({
    homeDir: "/home/example",
    run: async (argv) => {
      seen.push(argv.join(" "));
      return { code: 1, stdout: "", stderr: "Cannot connect" };
    },
    sharedWith: (engine, name) => shared.get(`${engine} ${name}`) ?? null,
  });
  const destroy = () =>
    containers.handle("world.containers.destroy", {
      engine: "docker",
      name: "herdr-world-share-demo",
    });
  await expect(destroy()).rejects.toThrow(
    "shared with dev-b@example.test; revoke the share first",
  );
  // Nothing was removed (the read-back after an action only lists).
  expect(seen.some((call) => /\b(rm|stop)\b/.test(call))).toBe(false);
  shared.clear();
  await expect(destroy()).rejects.toThrow("Docker");
  expect(seen.length).toBeGreaterThan(0);
});

test("an old Stop or Remove dialog confirmed after the container was made again under its name does nothing", async () => {
  const seen: string[] = [];
  const listed = JSON.stringify({
    ID: "d".repeat(12),
    Names: "herdr-world-share-demo",
    Image: "localhost/herdr-world-pair-box:dev",
    State: "exited",
    Status: "Exited (0) 1 minute ago",
    Labels: "herdr-world.share=demo,herdr-world.access=shared-account",
  });
  const containers = createContainers({
    homeDir: "/home/example",
    run: async (argv) => {
      seen.push(argv.slice(0, 2).join(" "));
      return { code: 0, stdout: argv[1] === "ps" ? listed : "", stderr: "" };
    },
  });
  // (Start again is checked in placement.test.ts; it probes the engine first.)
  for (const method of ["world.containers.stop", "world.containers.destroy"])
    await expect(
      containers.handle(method, {
        engine: "docker",
        name: "herdr-world-share-demo",
        id: "c".repeat(12),
      }),
    ).rejects.toThrow("removed and made again since you looked");
  // Only the engine's list was read; nothing was stopped, removed or started.
  expect(
    seen.every(
      (call) =>
        call.endsWith("ps") ||
        call.endsWith("info") ||
        call.endsWith("version"),
    ),
  ).toBe(true);
  expect(seen.some((call) => /stop|rm|start/.test(call))).toBe(false);
});

test("while sharing is off, no engine is called: a look and a start are refused; stop and remove still work", async () => {
  const seen: string[][] = [];
  const run: EngineRun = async (argv) => {
    seen.push(argv);
    return { code: 0, stdout: "", stderr: "" };
  };
  const containers = createContainers({
    run,
    homeDir: "/home/example",
    enabled: async () => false,
  });
  await expect(containers.handle("world.containers.list", {})).rejects.toThrow(
    "Sharing is off",
  );
  await expect(
    containers.handle("world.containers.start", startParams),
  ).rejects.toThrow("Sharing is off");
  expect(seen).toEqual([]);
  // A stop passes the switch to the engine (this fake engine has no such
  // container, so the stop itself fails there).
  const stopped = await containers
    .handle("world.containers.stop", {
      engine: "docker",
      name: "herdr-world-share-demo",
    })
    .catch((error: Error) => error.message);
  expect(String(stopped)).not.toContain("Sharing is off");
  expect(seen.length).toBeGreaterThan(0);
});
