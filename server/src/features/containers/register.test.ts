import { expect, test } from "bun:test";
import { Value } from "typebox/value";
import type { EngineRun } from "../../containers/engines";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
import { inspectedImage } from "../../containers/testing/docker";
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
      { engine: "docker", name: "herdr-world-share-demo" },
    ],
    [
      "world.containers.destroy",
      { engine: "podman", name: "herdr-world-share-demo" },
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
  expect(check({ logins: [] })).toBe(false);
  expect(check({ engine: undefined })).toBe(true);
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

test("without a named engine the one chosen in World's settings is used, and none chosen is refused", async () => {
  const seen: string[][] = [];
  const run: EngineRun = async (argv) => {
    seen.push(argv);
    return { code: 1, stdout: "", stderr: "Cannot connect" };
  };
  const unnamed = {
    share_id: startParams.share_id,
    access: startParams.access,
    logins: startParams.logins,
  };
  const chosen = createContainers({
    run,
    homeDir: "/home/example",
    chosenEngine: async () => "podman",
  });
  await expect(
    chosen.handle("world.containers.start", unnamed),
  ).rejects.toThrow("Podman");
  // The start itself went to the chosen engine only; the read-back that
  // follows every action (the published inventory) lists both engines.
  const starting = seen.slice(
    0,
    seen.findIndex((argv) => argv[0] === "docker"),
  );
  expect(starting.length).toBeGreaterThan(0);
  expect(starting.every((argv) => argv[0] === "podman")).toBe(true);
  const unset = createContainers({
    run,
    homeDir: "/home/example",
    chosenEngine: async () => null,
  });
  await expect(unset.handle("world.containers.start", unnamed)).rejects.toThrow(
    "Choose Docker or Podman in Settings",
  );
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
  expect(
    await failing.handle("world.containers.list", { engine: "docker" }),
  ).toMatchObject({
    containers: [],
    unavailable: [{ engine: "docker" }],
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
