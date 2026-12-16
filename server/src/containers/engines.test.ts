import { describe, expect, test } from "bun:test";
import {
  dockerEngine,
  type EngineRun,
  podmanEngine,
  probeContainerEngines,
} from "./engines";

type Reply =
  | { code: number; stdout?: string; stderr?: string }
  | { throws: Error & { code?: string } };

function fakeRun(replies: Record<string, Reply>): {
  run: EngineRun;
  calls: string[][];
} {
  const calls: string[][] = [];
  const run: EngineRun = async (argv) => {
    calls.push(argv);
    const reply = replies[argv.join(" ")];
    if (!reply) throw new Error(`unexpected argv: ${argv.join(" ")}`);
    if ("throws" in reply) throw reply.throws;
    return { code: reply.code, stdout: reply.stdout ?? "", stderr: "" };
  };
  return { run, calls };
}

const missing = () =>
  Object.assign(new Error("Executable not found in $PATH"), {
    code: "ENOENT",
  });

const DOCKER_INFO = "docker info --format {{json .}}";
const PODMAN_INFO = "podman info --format json";

describe("Docker", () => {
  test("a running rootless daemon", async () => {
    const { run } = fakeRun({
      [DOCKER_INFO]: {
        code: 0,
        stdout: JSON.stringify({
          ServerVersion: "27.3.1",
          SecurityOptions: ["name=seccomp,profile=builtin", "name=rootless"],
        }),
      },
    });
    expect(await dockerEngine.probe(run)).toEqual({
      id: "docker",
      label: "Docker",
      state: "ready",
      version: "27.3.1",
      rootless: true,
      detail: "Running rootless.",
    });
  });

  test("a running daemon with root", async () => {
    const { run } = fakeRun({
      [DOCKER_INFO]: {
        code: 0,
        stdout: JSON.stringify({
          ServerVersion: "27.3.1",
          SecurityOptions: ["name=seccomp,profile=builtin"],
        }),
      },
    });
    const probe = await dockerEngine.probe(run);
    expect(probe.rootless).toBe(false);
    expect(probe.detail).toBe("Running with root.");
  });

  test("installed, daemon stopped", async () => {
    const { run } = fakeRun({
      [DOCKER_INFO]: { code: 1, stderr: "Cannot connect to the Docker daemon" },
      "docker --version": {
        code: 0,
        stdout: "Docker version 27.3.1, build ce12230",
      },
    });
    expect(await dockerEngine.probe(run)).toMatchObject({
      state: "stopped",
      version: "27.3.1",
      rootless: null,
      detail: "Installed, but its daemon isn't running.",
    });
  });

  test("not installed: no second probe", async () => {
    const { run, calls } = fakeRun({ [DOCKER_INFO]: { throws: missing() } });
    expect(await dockerEngine.probe(run)).toMatchObject({
      state: "missing",
      version: null,
      detail: "Docker isn't installed on this computer.",
    });
    expect(calls).toHaveLength(1);
  });

  test("a timeout is unknown, never missing", async () => {
    const { run } = fakeRun({
      [DOCKER_INFO]: { throws: new Error("docker timed out after 5000ms") },
      "docker --version": { code: 0, stdout: "Docker version 27.3.1" },
    });
    expect(await dockerEngine.probe(run)).toMatchObject({
      state: "unknown",
      version: "27.3.1",
      detail: "Docker didn't answer in time.",
    });
  });

  test("an unreadable answer is unknown", async () => {
    const { run } = fakeRun({ [DOCKER_INFO]: { code: 0, stdout: "not json" } });
    expect(await dockerEngine.probe(run)).toMatchObject({
      state: "unknown",
      detail: "World couldn't read Docker's status.",
    });
  });
});

describe("Podman", () => {
  test("a running rootless engine", async () => {
    const { run } = fakeRun({
      [PODMAN_INFO]: {
        code: 0,
        stdout: JSON.stringify({
          host: { security: { rootless: true } },
          version: { Version: "5.2.3" },
        }),
      },
    });
    expect(await podmanEngine.probe(run)).toEqual({
      id: "podman",
      label: "Podman",
      state: "ready",
      version: "5.2.3",
      rootless: true,
      detail: "Running rootless.",
    });
  });

  test("installed, machine stopped", async () => {
    const { run } = fakeRun({
      [PODMAN_INFO]: { code: 125, stderr: "Cannot connect to Podman" },
      "podman --version": { code: 0, stdout: "podman version 5.2.3" },
    });
    expect(await podmanEngine.probe(run)).toMatchObject({
      state: "stopped",
      version: "5.2.3",
      detail: "Installed, but its machine isn't running.",
    });
  });

  test("rootless unreadable stays null", async () => {
    const { run } = fakeRun({
      [PODMAN_INFO]: { code: 0, stdout: JSON.stringify({ version: {} }) },
    });
    expect(await podmanEngine.probe(run)).toMatchObject({
      state: "ready",
      version: null,
      rootless: null,
      detail: "Running.",
    });
  });
});

test("every engine is probed, in order", async () => {
  const { run } = fakeRun({
    [DOCKER_INFO]: { throws: missing() },
    [PODMAN_INFO]: { throws: missing() },
  });
  const probes = await probeContainerEngines(run);
  expect(probes.map((probe) => [probe.id, probe.state])).toEqual([
    ["docker", "missing"],
    ["podman", "missing"],
  ]);
});
