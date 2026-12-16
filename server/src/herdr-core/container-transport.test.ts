import { afterEach, expect, spyOn, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContainerCoreConnectionProfile } from "../connections/container-profile";
import * as sshConfig from "../connections/ssh-profile-runtime";
import { SHARE_OUTPUT_LIMIT_BYTES } from "../containers/bounded-run";
import type { EngineRun } from "../containers/engines";
import { PAIR_BOX, pairBoxPlainArgv } from "../containers/share-container";
import { SET_WORLD_LOGIN_SCRIPT } from "../containers/share-keys";
import type { CopyProcessOptions } from "../share/copy-process";
import * as copyProcess from "../share/copy-process";
import { fakeLoginOptions, fakeWorldKeys } from "../share/keys/testing/keys";
import { LOGIN_KEY } from "../share/testing/keys";
import { SSH_NONINTERACTIVE_ARGS } from "../terminal/ssh-command";
import * as tunnels from "../terminal/ssh-tunnel";
import {
  type ContainerCoreTransportDependencies,
  containerCoreTransport,
  containerSshOptions,
  pinnedHostKeyLine,
} from "./container-transport";
import { CoreUnavailableError } from "./errors";
import {
  coreHarnessReadiness,
  coreHostForProfile,
  coreHostScope,
  resolveCoreExecutable,
} from "./host";
import { SharedRouteSlot, shareRouteOptions } from "./share-route";

/** World's own login, as the route options carry it. */
const LOGIN = fakeLoginOptions("/run/synthetic");

import { coreTransportForProfile } from "./transport";

const HOST_KEY =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample02";
const REMOTE_SOCKET = "/workspace/state/herdr-core/default/default.sock";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function profile(
  patch: Partial<ContainerCoreConnectionProfile> = {},
): ContainerCoreConnectionProfile {
  return {
    id: "share-docker-demo",
    label: "Shared container demo",
    type: "container",
    runtime: "herdr-core",
    container_engine: "docker",
    share_id: "demo",
    auto_connect: true,
    ...patch,
  };
}

/** A private runtime directory, an engine and a remote read, all recorded. */
function harness(engine: EngineRun) {
  const directory = mkdtempSync(join(tmpdir(), "share-route-"));
  roots.push(directory);
  const engineCalls: string[][] = [];
  const reads: string[][] = [];
  const tunnelConfigs: tunnels.SshTunnelConfig[] = [];
  const spawned: string[][] = [];
  const keyCalls: { argv: string[]; input: string | undefined }[] = [];
  const dependencies: ContainerCoreTransportDependencies = {
    keys: fakeWorldKeys(),
    keyRun: async (argv, options) => {
      keyCalls.push({ argv: [...argv], input: options.input });
      return { code: 0, stdout: "", stderr: "" };
    },
    createConfig: (destination) => ({
      socketPath: join(directory, "control.sock"),
      clientSocketPath: join(directory, "render.sock"),
      sshHost: destination,
      hasExplicitSocketPath: false,
      hasExplicitClientSocketPath: false,
      ownedRuntimeDirectory: directory,
      masterControlPath: join(directory, "m.ctl"),
    }),
    run: async (argv, timeoutMs) => {
      engineCalls.push(argv);
      return engine(argv, timeoutMs);
    },
    readRemote: async (argv) => {
      reads.push(argv);
      return { code: 0, stdout: REMOTE_SOCKET };
    },
    // The real tunnel manager, with only its process replaced.
    createTunnel: (args) => {
      tunnelConfigs.push(args.config);
      return tunnels.createSshTunnelManager({
        ...args,
        dependencies: {
          platform: "linux",
          exists: () => true,
          spawn: (argv) => {
            spawned.push(argv);
            const exit = Promise.withResolvers<number>();
            return { exited: exit.promise, kill: () => exit.resolve(0) };
          },
        },
      });
    },
  };
  return {
    directory,
    engineCalls,
    reads,
    tunnelConfigs,
    spawned,
    keyCalls,
    dependencies,
  };
}

const runningEngine: EngineRun = async () => ({
  code: 0,
  stdout: `${HOST_KEY} root@pair-box\n`,
  stderr: "",
});

test("the route is derived from engine and share id alone: golden host-key, read and tunnel argv", async () => {
  const route = harness(runningEngine);
  const transport = containerCoreTransport(
    profile(),
    { connectionId: "share-docker-demo" },
    route.dependencies,
  );
  try {
    expect(await transport.open(new AbortController().signal)).toBe(
      join(route.directory, "control.sock"),
    );
    const knownHosts = join(route.directory, "known_hosts");
    // Golden: the whole argv, written out, so any change to the route's
    // pins (or to the policy they sit beside) shows here.
    const policy = [
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=yes",
      "-o",
      "PermitLocalCommand=no",
      "-o",
      "RequestTTY=no",
      "-o",
      "ControlMaster=no",
      "-o",
      "ControlPath=none",
      "-o",
      "ControlPersist=no",
      "-o",
      "ConnectTimeout=8",
      "-o",
      "ConnectionAttempts=1",
      "-o",
      "ServerAliveInterval=10",
      "-o",
      "ServerAliveCountMax=3",
    ];
    expect(policy).toEqual([...SSH_NONINTERACTIVE_ARGS]);
    const options = [
      "-F",
      "/dev/null",
      "-o",
      "ForwardAgent=no",
      "-o",
      "ForwardX11=no",
      "-o",
      "ProxyCommand=docker exec -i -w / -u 0 herdr-world-share-demo /usr/local/sbin/pair-box-login /usr/sbin/sshd -i -e -f /etc/herdr-share/sshd_config",
      "-o",
      "HostKeyAlias=herdr-world-share-demo",
      "-o",
      `UserKnownHostsFile=${knownHosts}`,
      "-o",
      "GlobalKnownHostsFile=/dev/null",
      "-o",
      "CheckHostIP=no",
      "-o",
      "UpdateHostKeys=no",
      ...fakeLoginOptions(route.directory).flatMap((option) => ["-o", option]),
    ];
    // World's own key, and only it, goes into that container first.
    expect(route.keyCalls).toEqual([
      {
        argv: [
          "docker",
          "exec",
          "-i",
          "-w",
          "/",
          "-u",
          "0",
          "herdr-world-share-demo",
          "/usr/local/sbin/pair-box-login",
          ...pairBoxPlainArgv(["/bin/sh", "-c", SET_WORLD_LOGIN_SCRIPT]),
        ],
        input: `${LOGIN_KEY} herdr-world-own\n`,
      },
    ]);
    expect(readFileSync(join(route.directory, "world_key.pub"), "utf8")).toBe(
      `${LOGIN_KEY}\n`,
    );
    expect(route.engineCalls).toEqual([
      [
        "docker",
        "exec",
        "-w",
        "/",
        "-u",
        "0",
        "herdr-world-share-demo",
        "/usr/local/sbin/pair-box-login",
        "/bin/cat",
        "--",
        "/etc/herdr-share/login/ssh_host_ed25519_key.pub",
      ],
    ]);
    expect(readFileSync(knownHosts, "utf8")).toBe(
      `herdr-world-share-demo ${HOST_KEY}\n`,
    );
    expect(statSync(knownHosts).mode & 0o777).toBe(0o600);
    const read = route.reads[0]!;
    // The lock read needs no forward, so it clears every one.
    expect(read.slice(0, -1)).toEqual([
      "ssh",
      ...policy,
      ...options,
      "-o",
      "ClearAllForwardings=yes",
      "--",
      "box@herdr-world-share-demo",
    ]);
    expect(read.at(-1)).toContain(
      "/workspace/state/herdr-core/default/core.lock",
    );
    // The socket forward keeps its own -L: no ClearAllForwardings, and a
    // forward that fails ends the tunnel.
    expect(route.spawned).toEqual([
      [
        "ssh",
        ...policy,
        ...options,
        "-o",
        "ExitOnForwardFailure=yes",
        "-o",
        "StreamLocalBindUnlink=yes",
        "-o",
        "StreamLocalBindMask=0177",
        "-N",
        "-L",
        `${join(route.directory, "control.sock")}:${REMOTE_SOCKET}`,
        "--",
        "box@herdr-world-share-demo",
      ],
    ]);
    // Strict host checking stays on; no command master carries the route.
    expect(read).toContain("StrictHostKeyChecking=yes");
    expect(route.tunnelConfigs[0]!.masterControlPath).toBeUndefined();
  } finally {
    await transport.close();
  }
  // The pinned key goes with the connection's own directory.
  expect(existsSync(route.directory)).toBe(false);
});

test("a Podman share logs in through Podman", () => {
  const options = containerSshOptions(
    profile({ container_engine: "podman", share_id: "team-7" }),
    "/tmp/herdr-world-ssh-abc123/known_hosts",
    LOGIN,
  );
  expect(options[7]).toBe(
    "ProxyCommand=podman exec -i -w / -u 0 herdr-world-share-team-7 /usr/local/sbin/pair-box-login /usr/sbin/sshd -i -e -f /etc/herdr-share/sshd_config",
  );
  expect(options[9]).toBe("HostKeyAlias=herdr-world-share-team-7");
});

test("nothing from a profile reaches the route unchecked", () => {
  expect(() =>
    containerSshOptions(
      profile({ share_id: "demo -oProxyCommand=sh" }),
      "/tmp/k",
      LOGIN,
    ),
  ).toThrow("invalid share id");
  expect(() =>
    containerSshOptions(profile(), "/tmp/a dir/known_hosts", LOGIN),
  ).toThrow("plain words");
  expect(() =>
    containerSshOptions(profile(), "/tmp/%d/known_hosts", LOGIN),
  ).toThrow("plain words");
});

test("a container that won't take World's own key is not logged in to", async () => {
  const route = harness(runningEngine);
  const transport = containerCoreTransport(
    profile(),
    { connectionId: "share-docker-demo" },
    {
      ...route.dependencies,
      keyRun: async () => ({ code: 1, stdout: "", stderr: "" }),
    },
  );
  await expect(transport.open(new AbortController().signal)).rejects.toThrow(
    "couldn't let its own key into herdr-world-share-demo",
  );
  expect([route.reads, route.spawned]).toEqual([[], []]);
  await transport.close();
  const keyless = containerCoreTransport(
    profile(),
    { connectionId: "share-docker-demo" },
    { ...harness(runningEngine).dependencies, keys: undefined },
  );
  await expect(keyless.open(new AbortController().signal)).rejects.toThrow(
    "no SSH key of its own",
  );
  await keyless.close();
});

test("only one ed25519 key line is pinned", () => {
  expect(pinnedHostKeyLine(profile(), `${HOST_KEY}\n`)).toBe(
    `herdr-world-share-demo ${HOST_KEY}\n`,
  );
  for (const printed of [
    "",
    "ssh-rsa AAAAB3NzaC1yc2E root@pair-box\n",
    `${HOST_KEY}\n${HOST_KEY}\n`,
    `@cert-authority * ${HOST_KEY}`,
  ])
    expect(() => pinnedHostKeyLine(profile(), printed)).toThrow(
      "no readable SSH host key",
    );
});

test("an engine that is missing, slow or has no such container stops the connect before any SSH", async () => {
  const cases: [EngineRun, string][] = [
    [
      async () => {
        throw new Error("spawn docker ENOENT");
      },
      "Docker isn't installed here",
    ],
    [
      async () => {
        throw new Error("docker exec timed out after 10000ms");
      },
      "Docker didn't answer in time",
    ],
    [
      async () => ({
        code: 1,
        stdout: "",
        stderr: "Error: No such container: herdr-world-share-demo",
      }),
      "herdr-world-share-demo isn't running in Docker",
    ],
    [
      async () => ({ code: 0, stdout: "not a key\n", stderr: "" }),
      "no readable SSH host key",
    ],
  ];
  for (const [engine, message] of cases) {
    const route = harness(engine);
    const transport = containerCoreTransport(
      profile(),
      { connectionId: "share-docker-demo" },
      route.dependencies,
    );
    const opened = transport.open(new AbortController().signal);
    await expect(opened).rejects.toThrow(message);
    await expect(opened).rejects.toBeInstanceOf(CoreUnavailableError);
    expect(route.reads).toEqual([]);
    expect(route.spawned).toEqual([]);
    await transport.close();
    expect(existsSync(route.directory)).toBe(false);
  }
});

test("profile selection routes a share container's core through its engine", async () => {
  const route = harness(runningEngine);
  const config = route.dependencies.createConfig!("", profile());
  const configSpy = spyOn(
    sshConfig,
    "createSshProfileRuntimeConfig",
  ).mockImplementation(() => config);
  // Both reads go through the capped process port.
  const runSpy = spyOn(copyProcess, "spawnCopyProcess").mockImplementation(
    async (argv, options) => {
      expect(options.maxOutputBytes).toBeGreaterThan(0);
      const result =
        argv[0] === "ssh"
          ? { code: 0, stdout: REMOTE_SOCKET, stderr: "" }
          : await runningEngine([...argv], 0);
      return { ...result, stdout: new TextEncoder().encode(result.stdout) };
    },
  );
  const tunnelSpy = spyOn(tunnels, "createSshTunnelManager").mockImplementation(
    () => ({
      startAutoSshTunnel: async () => {},
      cleanupAutoSshTunnel: async () => {},
    }),
  );
  try {
    const transport = coreTransportForProfile(profile(), {
      connectionId: "share-docker-demo",
      platform: "linux",
      keys: fakeWorldKeys(),
    });
    expect(await transport.open(new AbortController().signal)).toBe(
      config.socketPath,
    );
    const calls = runSpy.mock.calls.map(([argv]) => argv);
    // The host key, then World's own key into the container, then the lock.
    expect(calls[0]![0]).toBe("docker");
    expect(calls[1]).toContain(SET_WORLD_LOGIN_SCRIPT);
    expect(calls[2]).toContain("box@herdr-world-share-demo");
    expect(calls[2]).toContain("IdentityAgent=/run/synthetic/world-agent.sock");
    await transport.close();
  } finally {
    configSpy.mockRestore();
    runSpy.mockRestore();
    tunnelSpy.mockRestore();
  }
});

test("a share container's scripts run inside it through its engine, never on this computer", async () => {
  const calls: [readonly string[], CopyProcessOptions][] = [];
  const unused = async (): Promise<never> => {
    throw new Error("a share container never runs through the SSH helpers");
  };
  const host = coreHostForProfile(profile({ container_engine: "podman" }), {
    run: unused,
    runInput: unused,
    containerProcess: async (argv, options) => {
      calls.push([argv, options]);
      return { code: 0, stdout: new TextEncoder().encode("ok"), stderr: "" };
    },
  });
  expect(host.destination).toBe("box@herdr-world-share-demo");
  expect(host.windows).toBe(false);
  expect(await host.run("printf ok", 1000)).toMatchObject({
    code: 0,
    stdout: "ok",
  });
  await host.runInput!("cat > f", "data", 1000);
  expect(calls).toEqual([
    [
      [
        "podman",
        "exec",
        "-u",
        "box",
        "herdr-world-share-demo",
        "/usr/local/bin/pair-box-exec",
        "sh",
        "-c",
        "printf ok",
      ],
      { timeoutMs: 1000, maxOutputBytes: SHARE_OUTPUT_LIMIT_BYTES },
    ],
    [
      [
        "podman",
        "exec",
        "-i",
        "-u",
        "box",
        "herdr-world-share-demo",
        "/usr/local/bin/pair-box-exec",
        "sh",
        "-c",
        "cat > f",
      ],
      {
        timeoutMs: 1000,
        maxOutputBytes: SHARE_OUTPUT_LIMIT_BYTES,
        stdin: { text: "data" },
      },
    ],
  ]);
});

test("a host added for one container reaches that container by its id, never another under the name (R2-C2)", async () => {
  const id = "c".repeat(64);
  const calls: (readonly string[])[] = [];
  const host = coreHostForProfile(profile({ container_id: id }), {
    containerProcess: async (argv) => {
      calls.push(argv);
      return { code: 0, stdout: new TextEncoder().encode(""), stderr: "" };
    },
  });
  await host.run("true", 1000);
  expect(await host.openArgv!(["true"])).toEqual([
    "docker",
    "exec",
    "-i",
    "-u",
    "box",
    id,
    PAIR_BOX.exec,
    "true",
  ]);
  expect(calls).toEqual([
    ["docker", "exec", "-u", "box", id, PAIR_BOX.exec, "sh", "-c", "true"],
  ]);
  // Its core's login goes to the same container.
  expect(
    containerSshOptions(
      profile({ container_id: id }),
      "/run/synthetic/kh",
      LOGIN,
    ).find((option) => option.startsWith("ProxyCommand=")),
  ).toContain(` ${id} `);
});

test("a share container that prints past the cap fails the script plainly", async () => {
  const host = coreHostForProfile(profile(), {
    containerProcess: async (argv, options) => {
      throw new Error(
        `${argv[0]} printed more than ${options.maxOutputBytes} bytes`,
      );
    },
  });
  await expect(host.run("cat big", 1000)).rejects.toThrow(
    `docker printed more than ${SHARE_OUTPUT_LIMIT_BYTES} bytes`,
  );
});

test("a share container's probes run a plain sh with the image's fixed HOME and PATH, never the account's rc shell", async () => {
  const scripts: string[] = [];
  const host = coreHostForProfile(profile(), {
    containerProcess: async (argv) => {
      scripts.push(argv.at(-1)!);
      return {
        code: 0,
        stdout: new TextEncoder().encode("/usr/local/bin/tool\n"),
        stderr: "",
      };
    },
  });
  await coreHarnessReadiness(host, ["claude"]);
  await resolveCoreExecutable(host, "claude").catch(() => undefined);
  expect(scripts).toHaveLength(2);
  for (const script of scripts) {
    expect(
      script.startsWith(
        "'/usr/bin/env' '-i' 'HOME=/workspace/home' 'PATH=/usr/local/bin:/usr/bin:/bin' '/bin/sh' ",
      ),
    ).toBe(true);
    // Never the account shell's interactive or login flags.
    expect(script).not.toContain("SHELL");
    expect(script).not.toContain("-ic");
  }
});

test("a container another person shared is never opened on this computer's engine", async () => {
  const recipient = profile({
    share_role: "recipient",
    share_uid: "s-0123456789abcdefghijklmnop",
  });
  const refusal = "another person shares it from their computer";
  const route = harness(runningEngine);
  const transport = containerCoreTransport(
    recipient,
    { connectionId: "shared-demo" },
    route.dependencies,
  );
  await expect(transport.open(new AbortController().signal)).rejects.toThrow(
    refusal,
  );
  expect([route.engineCalls, route.reads, route.spawned]).toEqual([[], [], []]);
  await transport.close();
  const host = coreHostForProfile(recipient, {
    containerProcess: async (): Promise<never> => {
      throw new Error("nothing may run for another person's container");
    },
  });
  await expect(host.run("id", 1000)).rejects.toThrow(refusal);
  await expect(host.runInput!("cat", "data", 1000)).rejects.toThrow(refusal);
});

test("another person's container is opened over the route sharing gives, and only that", async () => {
  const uid = "s-0123456789abcdefghijklmnop";
  const asked: string[] = [];
  const sharedRoutes = new SharedRouteSlot();
  sharedRoutes.fill({
    async open(of) {
      asked.push(of);
      return shareRouteOptions(
        "demo",
        ["ProxyCommand=none", "HostName=127.0.0.1", "Port=4102"],
        "/run/synthetic/known_hosts",
        LOGIN,
      );
    },
  });
  const ran: string[][] = [];
  const host = coreHostForProfile(
    profile({ share_role: "recipient", share_uid: uid }),
    {
      sharedRoutes,
      containerProcess: async (argv) => {
        ran.push([...argv]);
        throw new Error("synthetic end");
      },
    },
  );
  await expect(host.run("id", 1000)).rejects.toThrow("synthetic end");
  expect(asked).toEqual([uid]);
  expect(coreHostScope(host)).toBe(`container:shared:${uid}`);
  const [argv = []] = ran;
  expect(argv[0]).toBe("ssh");
  // This computer's SSH config is never read, and nothing is forwarded.
  for (const option of [
    "/dev/null",
    "StrictHostKeyChecking=yes",
    "BatchMode=yes",
    "ForwardAgent=no",
    "ClearAllForwardings=yes",
    "ProxyCommand=none",
    "HostKeyAlias=herdr-world-share-demo",
    "UserKnownHostsFile=/run/synthetic/known_hosts",
  ])
    expect(argv).toContain(option);
  expect(argv.at(-1)).toBe("sh -c 'id'");
  expect(argv).not.toContain("docker");
});

test("a command is held open in a shared container over this World's own way in", async () => {
  const command = ["/usr/bin/env", "-i", "HOME=/workspace/home", "it's one"];
  expect(await coreHostForProfile(profile()).openArgv!(command)).toEqual([
    "docker",
    "exec",
    "-i",
    "-u",
    "box",
    "herdr-world-share-demo",
    "/usr/local/bin/pair-box-exec",
    ...command,
  ]);
  const uid = "s-0123456789abcdefghijklmnop";
  const recipient = profile({ share_role: "recipient", share_uid: uid });
  // Without sharing there is no way in, and none is made up.
  await expect(
    coreHostForProfile(recipient).openArgv!(command),
  ).rejects.toThrow("another person shares it from their computer");
  const sharedRoutes = new SharedRouteSlot();
  sharedRoutes.fill({
    open: async () =>
      shareRouteOptions(
        "demo",
        ["ProxyCommand=none", "HostName=127.0.0.1", "Port=4102"],
        "/run/synthetic/known_hosts",
        LOGIN,
      ),
  });
  const argv = await coreHostForProfile(recipient, { sharedRoutes }).openArgv!(
    command,
  );
  expect(argv[0]).toBe("ssh");
  for (const option of [
    "/dev/null",
    "StrictHostKeyChecking=yes",
    "BatchMode=yes",
    "ForwardAgent=no",
    "ClearAllForwardings=yes",
    "HostKeyAlias=herdr-world-share-demo",
    "UserKnownHostsFile=/run/synthetic/known_hosts",
  ])
    expect(argv).toContain(option);
  expect(argv.at(-1)).toBe(
    "'/usr/bin/env' '-i' 'HOME=/workspace/home' 'it'\\''s one'",
  );
  expect(argv).not.toContain("docker");
  expect(argv.at(-2)).toBe("box@herdr-world-share-demo");
  // A paid run goes on under the person's own account, never box (D17).
  expect(await coreHostForProfile(profile()).runArgv!(command)).toEqual([
    "docker",
    "exec",
    "-i",
    "-u",
    "sharer",
    "herdr-world-share-demo",
    "/usr/local/bin/pair-box-exec",
    ...command,
  ]);
  const run = await coreHostForProfile(recipient, { sharedRoutes }).runArgv!(
    command,
  );
  expect(run.at(-2)).toBe("guest@herdr-world-share-demo");
  expect(run.at(-1)).toBe(argv.at(-1));
  expect(run).toContain("HostKeyAlias=herdr-world-share-demo");
  // Not a shared container: nothing is ever held open.
  expect(
    coreHostForProfile({
      ...profile(),
      type: "local",
    } as unknown as ContainerCoreConnectionProfile).openArgv,
  ).toBeUndefined();
});
