import { expect, test } from "bun:test";
import { Value } from "typebox/value";
import { admitVerb, VerbRefusal } from "../../verbs/admission";
import { ACTORS, type Admission } from "../../verbs/types";
import type { EngineRun } from "../../containers/engines";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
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
const startParams = {
  share_id: "demo",
  engine: "docker",
  access: "shared-account",
};

test("list is allowed for the browser; start, stop and destroy need its confirmation; no other actor is admitted", () => {
  expect(verb("containers.list").policy.browser).toBe("allow");
  admitVerb(verb("containers.list"), {}, admission("browser"));
  for (const [name, params] of [
    ["containers.start", startParams],
    ["containers.stop", { engine: "docker", name: "herdr-world-share-demo" }],
    [
      "containers.destroy",
      { engine: "podman", name: "herdr-world-share-demo" },
    ],
  ] as const) {
    expect(verb(name).policy.browser).toBe("confirm");
    expect(() => admitVerb(verb(name), params, admission("browser"))).toThrow(
      "confirmation is required",
    );
    admitVerb(verb(name), params, admission("browser", true));
  }
  for (const v of containersVerbs)
    for (const actor of ACTORS.filter((a) => a !== "browser"))
      expect(() => admitVerb(v, {}, admission(actor, true))).toThrow(
        VerbRefusal,
      );
});

test("start input rejects unknown engines, bad share ids and limits outside the fixed bounds", () => {
  const check = (extra: object) =>
    Value.Check(verb("containers.start").input, { ...startParams, ...extra });
  expect(check({})).toBe(true);
  expect(check({ engine: "lxc" })).toBe(false);
  expect(check({ share_id: "Bad Id; x" })).toBe(false);
  expect(check({ memory_mb: 1 })).toBe(false);
  expect(check({ memory_mb: 10_000_000 })).toBe(false);
  expect(check({ cpus: 64 })).toBe(false);
  expect(check({ pids: 5 })).toBe(false);
  expect(check({ access: "root" })).toBe(false);
});

test("the spec is fixed server-side: hardened volume, no network, share-named workspace", () => {
  const spec = shareSpec(startParams, "docker");
  expect(spec).toMatchObject({
    image: PAIR_BOX_IMAGE,
    network: { mode: "none" },
    name: "herdr-world-share-demo",
    workdir: "/workspace",
    mounts: [{ kind: "volume", volume: "herdr-world-share-demo" }],
    limits: { memoryMb: 2048, cpus: 2, pids: 512 },
  });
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
    if (argv[1] === "run") return { code: 0, stdout: id, stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
  const containers = createContainers({ run, homeDir: "/home/example" });
  expect(await containers.handle("containers.start", startParams)).toEqual({
    container: { engine: "docker", id, name: "herdr-world-share-demo" },
  });
  expect(seen.some((argv) => argv[1] === "run")).toBe(true);
  const failing = createContainers({
    run: async () => ({ code: 1, stdout: "", stderr: "x" }),
    homeDir: "/home/example",
  });
  await expect(failing.handle("containers.start", startParams)).rejects.toThrow(
    /Docker/,
  );
  expect(
    await failing.handle("containers.list", { engine: "docker" }),
  ).toMatchObject({
    containers: [],
    unavailable: [{ engine: "docker" }],
  });
});
