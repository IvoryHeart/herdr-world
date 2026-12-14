/**
 * The real Claude Code in a real pair-box container, run by World's own
 * launch through its model broker (openspec share-world, D5 and D11), with a
 * made-up token and a stand-in provider on this computer: the run works, the
 * token is nowhere in the container while it does, and the container reaches
 * no network and can't touch its login server's keys. Nothing here calls a
 * real provider. Opt in with HERDR_WORLD_LIVE_DOCKER=1 and
 * `bun run test --live server/src/share/broker/broker.live.test.ts`; see
 * `../copy-in.live.test.ts` for the image and DOCKER_HOST.
 * HERDR_WORLD_LIVE_IMAGE names another build of the recipe.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import {
  ConnectionManager,
  type ConnectionRuntime,
} from "../../connections/manager";
import {
  ConnectionProfileService,
  loadConnectionProfileBootstrap,
} from "../../connections/profile-service";
import { ConnectionProfileStore } from "../../connections/profiles";
import { runBounded } from "../../containers/bounded-run";
import { PAIR_BOX_IMAGE } from "../../containers/placement";
import { PAIR_BOX, shareLoginArgv } from "../../containers/share-container";
import { readShareHostKey } from "../../containers/share-keys";
import { createContainers } from "../../features/containers/service";
import { containerCoreTransport } from "../../herdr-core/container-transport";
import { coreHostForProfile } from "../../herdr-core/host";
import { until } from "../../herdr-core/testing/events";
import {
  isCanonicalHarness,
  setHarnessToken,
} from "../../integrations/harness-tokens";
import { fileVault } from "../../integrations/vault";
import type { BridgeRpcContext } from "../../rpc/context";
import { composeCore, handleCoreRpc } from "../../rpc/core";
import { systemScheduler } from "../../service/clock";
import { createSshTunnelManager } from "../../terminal/ssh-tunnel";
import { silentLogger } from "../../utils/logger";
import { claudeSharedRun } from "../harness/claude";
import { startLoginProcess } from "../login/process";
import { acceptedPair, stopPairs } from "../login/testing/pair";
import { createRunBrokers } from "./runs";
import { fakeProvider } from "./testing/provider";

const live = process.env.HERDR_WORLD_LIVE_DOCKER === "1";
const liveTest = live ? test : test.skip;
/** Made up, and unlike anything else in the container. */
const TOKEN = `synthetic-${crypto.randomUUID()}-${crypto.randomUUID()}`;
const shareId = `model-${crypto.randomUUID().slice(0, 8)}`;
const name = `herdr-world-share-${shareId}`;
const at = { engine: "docker", shareId } as const;
const provider = fakeProvider(claudeSharedRun.model.origin);
let root = "";
let containers: ReturnType<typeof createContainers>;
/** Holds this test's throwaway key; test runs never see a person's agent. */
let agent: Bun.Subprocess<"ignore", "pipe", "ignore"> | undefined;
let agentEnv: string[] = [];
const withAgent = (argv: readonly string[]) => [...agentEnv, ...argv];

/** One command in the container as its account, as either person could run it. */
const inside = async (command: string[], input = "") => {
  const result = await runBounded(
    ["docker", "exec", "-i", "-u", "box", name, ...command],
    { timeoutMs: 120_000, input },
  );
  return { ...result, stdout: result.stdout.trim() };
};
const asBox = (script: string) => inside(["sh", "-c", `${script} 2>&1`]);
/** Where each word is in the container: processes, memory and files. */
async function scan(words: string[]) {
  const source = await readFile(join(import.meta.dir, "testing/scan.mjs"));
  await inside(["sh", "-c", "cat >/tmp/scan.mjs"], source.toString());
  const backwards = words.map((word) => [...word].reverse().join(""));
  const { stdout, code } = await inside(
    ["node", "/tmp/scan.mjs"],
    backwards.join("\n"),
  );
  if (code !== 0) throw new Error("the scan failed");
  return JSON.parse(stdout) as {
    processes: number;
    files: number;
    found: string[][];
  };
}
/** Whether a program of that name is running in the container. */
const running = async (word: string) =>
  (await Bun.$`docker top ${name} -eo pid,args`.text()).includes(word);

beforeAll(async () => {
  if (!live) return;
  root = await mkdtemp(join(tmpdir(), "hw-model-"));
  const key = join(root, "key");
  await Bun.$`ssh-keygen -q -t ed25519 -N "" -C "" -f ${key}`.quiet();
  const socket = join(root, "agent");
  agent = Bun.spawn(["ssh-agent", "-D", "-a", socket], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "ignore",
  });
  await agent.stdout.getReader().read();
  agentEnv = ["/usr/bin/env", `SSH_AUTH_SOCK=${socket}`];
  await Bun.$`${withAgent(["ssh-add", "-q", key])}`.quiet();
  containers = createContainers({
    homeDir: join(root, "home"),
    ...(process.env.HERDR_WORLD_LIVE_IMAGE
      ? { image: process.env.HERDR_WORLD_LIVE_IMAGE }
      : {}),
  });
  await containers.handle("world.containers.start", {
    share_id: shareId,
    engine: "docker",
    access: "shared-account",
    logins: [(await readFile(`${key}.pub`, "utf8")).trim()],
  });
}, 120_000);

afterAll(async () => {
  provider.stop();
  if (!live) return;
  await stopPairs();
  agent?.kill();
  await Bun.$`docker rm -f ${name}`.quiet().nothrow();
  await Bun.$`docker volume rm ${name} ${name}.key`.quiet().nothrow();
  await rm(root, { recursive: true, force: true });
}, 60_000);

liveTest(
  "the container reaches no network: not this computer, its addresses, the engine's gateway or the internet",
  async () => {
    const listener = Bun.serve({
      hostname: "0.0.0.0",
      port: 0,
      fetch: () => new Response("reached"),
    });
    try {
      const own = Object.values(networkInterfaces())
        .flatMap((each) => each ?? [])
        .filter(({ family, internal }) => family === "IPv4" && !internal)
        .map(({ address }) => address);
      const gateway =
        await Bun.$`docker network inspect bridge --format ${"{{(index .IPAM.Config 0).Gateway}}"}`.text();
      // What the engine calls this computer, as a container with a network
      // resolves it; the same one reaches the listener.
      const image = process.env.HERDR_WORLD_LIVE_IMAGE ?? PAIR_BOX_IMAGE;
      const open = await Bun.$`docker run --rm --entrypoint node ${image} -e ${`
        require("node:dns").lookup("host.docker.internal", (_, address) =>
          fetch("http://host.docker.internal:${listener.port}")
            .then((answer) => answer.text())
            .then((said) => console.log(JSON.stringify([address, said]))));`}`.json();
      expect(open[1]).toBe("reached");
      const places: [string, number | undefined][] = [
        "host.docker.internal",
        "gateway.docker.internal",
        gateway.trim(),
        open[0],
        ...own,
      ].map((host) => [host, listener.port]);
      places.push(["1.1.1.1", 443], ["example.com", 443]);
      const probe = `
        const { connect } = require("node:net");
        const places = ${JSON.stringify(places)};
        Promise.all(places.map(([host, port]) => new Promise((done) => {
          const socket = connect({ host, port });
          socket.on("connect", () => done("open"));
          socket.on("error", (error) => done(error.code));
        }))).then((said) => { console.log(JSON.stringify(said)); process.exit(0); });`;
      const said = JSON.parse((await inside(["node", "-e", probe])).stdout);
      expect(said).toHaveLength(places.length);
      for (const each of said)
        expect(["ENETUNREACH", "EAI_AGAIN"]).toContain(each);
    } finally {
      await listener.stop(true);
    }
  },
  60_000,
);

liveTest(
  "nobody in the container reads or replaces the login server's keys and settings, or becomes root",
  async () => {
    const first = await readShareHostKey(
      (argv, timeoutMs) => runBounded(argv, { timeoutMs }),
      at,
    );
    if (first.kind !== "ok") throw new Error("no host key");
    expect(first.stdout).toStartWith("ssh-ed25519 ");
    const refused = [
      `ls ${PAIR_BOX.hostKeyDir}`,
      `cat ${PAIR_BOX.hostKeyDir}/ssh_host_ed25519_key`,
      `cat ${PAIR_BOX.hostPublicKey}`,
      `rm -f ${PAIR_BOX.hostPublicKey}`,
      `mv ${PAIR_BOX.hostKeyDir} /etc/herdr-share/other`,
      "echo x >>/etc/herdr-share/sshd_config",
      `echo x >>${PAIR_BOX.loginKeys}`,
      "mv /run/herdr-share /run/other",
      "mv /run/sshd /run/other",
      "touch /run/mine",
      "flock -n /run/herdr-share/setup.lock true",
      `echo x >>${PAIR_BOX.login}`,
      `echo x >>${PAIR_BOX.modelRelay[1]}`,
      "setpriv --reuid 0 id",
      "unshare -Ur id",
      "chroot / id",
      "mount -t tmpfs x /mnt",
      `mount --bind /tmp ${PAIR_BOX.hostKeyDir}`,
      PAIR_BOX.login + " id",
      "su -c id </dev/null",
    ];
    for (const command of refused)
      expect([command, (await asBox(command)).code]).not.toEqual([command, 0]);
    const status = (await asBox("cat /proc/self/status /proc/1/status")).stdout;
    const line = (field: string) =>
      [...status.matchAll(new RegExp(`^${field}:\\s+(.*)$`, "gm"))].map(
        ([, value]) => value,
      );
    for (const set of ["CapInh", "CapPrm", "CapEff", "CapAmb"])
      expect(line(set)).toEqual(["0000000000000000", "0000000000000000"]);
    expect(line("NoNewPrivs")).toEqual(["1", "1"]);
    expect(line("Uid")).toEqual(Array(2).fill("10001\t10001\t10001\t10001"));

    // A stop keeps the key; removing the container ends it for good.
    const call = (method: string) =>
      containers.handle(`world.containers.${method}`, {
        engine: "docker",
        name,
      });
    const read = async () => {
      const key = await readShareHostKey(
        (argv, timeoutMs) => runBounded(argv, { timeoutMs }),
        at,
      );
      return key.kind === "ok" ? key.stdout : key.kind;
    };
    await call("stop");
    await call("start_again");
    expect(await read()).toBe(first.stdout);
    await call("destroy");
    const volumes = await Bun.$`docker volume ls -q`.text();
    expect(volumes.split("\n")).toContain(name);
    expect(volumes.split("\n")).not.toContain(`${name}.key`);
    await containers.handle("world.containers.start", {
      share_id: shareId,
      engine: "docker",
      access: "shared-account",
      logins: [(await readFile(join(root, "key.pub"), "utf8")).trim()],
    });
    const second = await read();
    expect(second).toStartWith("ssh-ed25519 ");
    expect(second).not.toBe(first.stdout);
  },
  120_000,
);

liveTest(
  "a run World starts reaches its model through the broker, and its token is nowhere in the container",
  async () => {
    const vaultPath = join(root, "source-secrets.json");
    const harness = claudeSharedRun.id;
    if (!isCanonicalHarness(harness)) throw new Error("no such harness");
    setHarnessToken(fileVault(vaultPath), harness, TOKEN, "oauth");
    const store = new ConnectionProfileStore({
      path: join(root, "connections.json"),
    });
    const { core, rpc } = composeCore({
      logger: silentLogger,
      changed: () => {},
      profiles: () => profiles,
      vaultPath,
      scheduler: systemScheduler,
      sendModelCall: provider.send,
      // The real route, with this test's own agent.
      transportFor: (profile, onTunnelExit) => {
        if (profile.type !== "container") throw new Error("not a container");
        return containerCoreTransport(
          profile,
          { connectionId: profile.id, onTunnelExit },
          {
            readRemote: (argv) =>
              runBounded(withAgent(argv), { timeoutMs: 20_000 }),
            createTunnel: (args) =>
              createSshTunnelManager({
                ...args,
                dependencies: {
                  spawn(argv) {
                    const tunnel = Bun.spawn(withAgent(argv), {
                      stdin: "ignore",
                      stdout: "ignore",
                      stderr: "ignore",
                    });
                    return {
                      exited: tunnel.exited,
                      stderr: Promise.resolve(""),
                      kill: (signal) => tunnel.kill(signal),
                    };
                  },
                },
              }),
          },
        );
      },
    });
    const profiles: ConnectionProfileService<ConnectionRuntime, never> =
      new ConnectionProfileService({
        manager: new ConnectionManager<ConnectionRuntime>("startup-default"),
        core: core.support as never,
        store,
        bootstrap: loadConnectionProfileBootstrap({
          store,
          startupProfile: {
            id: "startup-default",
            label: "Herdr",
            type: "local",
            control_socket_path: "/synthetic/herdr.sock",
            client_socket_path: "/synthetic/herdr-client.sock",
            auto_connect: false,
          },
          explicitStartupOverride: false,
        }),
        createRuntime: () => () => {
          throw new Error("no Herdr here");
        },
      });
    try {
      await profiles.create({
        id: "box",
        label: "box",
        type: "container",
        runtime: "herdr-core",
        container_engine: "docker",
        share_id: shareId,
        auto_connect: true,
      });
      await until(
        () => core.manager.status("box").state === "ready",
        30_000,
        () => JSON.stringify(core.manager.status("box")),
      );
      const lease = core.manager.readyRuntimeLease("box")!;
      const reached = Promise.withResolvers<void>();
      const looked = Promise.withResolvers<void>();
      provider.state.hold = async () => {
        reached.resolve();
        await looked.promise;
      };
      const answers: unknown[] = [];
      await handleCoreRpc({
        id: "1",
        method: "world.core.launch",
        params: {
          connection_id: "box",
          connection_generation: lease.generation,
          workspace_id: "hc:unplaced",
          kind: "claude",
          label: "Claude",
          text: "Say hello",
        },
        sendReply: (message: unknown) => answers.push(message),
        sendError: (_: string, error: unknown) => answers.push(String(error)),
        services: {
          coreControl: rpc,
          profiles: () => ({ profile: () => null }),
          publishWorldInvalidation: () => {},
        },
      } as unknown as BridgeRpcContext);
      expect(answers).toMatchObject([{ result: { status: "started" } }]);
      const { terminal_id: terminal } = (
        answers[0] as { result: { terminal_id: string } }
      ).result;

      // The answer is under way: look everywhere while the run lives.
      await reached.promise;
      expect(await running("/usr/local/bin/claude")).toBe(true);
      const asked = provider.seen[0]!;
      expect(asked.target).toBe("/v1/messages?beta=true");
      expect(asked.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
      expect(asked.body).toContain("Say hello");
      const environment = await asBox(
        "cat /proc/[0-9]*/environ | tr '\\0' '\\n' | grep -E '^(ANTHROPIC|CLAUDE_CODE_OAUTH)' | sort -u",
      );
      const placeholder = /world-run-[0-9a-f]{64}/.exec(environment.stdout)![0];
      const seen = await scan([TOKEN, placeholder]);
      expect(seen.processes).toBeGreaterThan(4);
      expect(seen.files).toBeGreaterThan(10);
      expect(seen.found[0]).toEqual([]);
      // The scan does find what is there.
      expect(seen.found[1]).toContain("environment");
      expect(seen.found[1]).toContain("memory");
      expect(JSON.stringify(answers)).not.toContain(TOKEN);
      expect(JSON.stringify(answers)).not.toContain(placeholder);

      // Another program of the account: the relay answers only to the run.
      const address = /ANTHROPIC_BASE_URL=(\S+)/.exec(environment.stdout)![1];
      const ask = (path: string, token: string) =>
        asBox(
          `curl -s -o /dev/null -w '%{http_code}' -X POST -d '{}' -H 'authorization: Bearer ${token}' ${address}${path}`,
        ).then(({ stdout }) => stdout);
      expect(await ask("/v1/messages", "someone-else")).toBe("401");
      expect(await ask("/v1/files", placeholder)).toBe("403");
      expect(provider.seen).toHaveLength(1);

      const over = Promise.withResolvers<void>();
      const unwatch = lease.runtime.watch(() => {
        if (lease.runtime.core.mirror.terminal(terminal)?.state !== "live")
          over.resolve();
      });
      const relay = /^\/proc\/(\d+)\//m.exec(
        (
          await asBox(
            `grep -lz '^${PAIR_BOX.modelRelay[1]}$' /proc/[0-9]*/cmdline`,
          )
        ).stdout,
      )![1];
      looked.resolve();
      await over.promise;
      unwatch();
      // The run's end alone ends its relay: this waits until it is gone.
      await inside(["tail", `--pid=${relay}`, "-f", "/dev/null"]);
      const after = await scan([TOKEN]);
      expect(after.found).toEqual([[]]);
      expect(await running("model-relay")).toBe(false);
      // Its transcript holds the stand-in's words: the run read its answer.
      const transcript = await asBox(
        `grep -rl '${provider.state.text}' ${PAIR_BOX.home}/.claude/projects`,
      );
      expect(transcript.stdout).toContain(".jsonl");
      // The placeholder died with it.
      expect(await ask("/v1/messages", placeholder)).toBe("000");
    } finally {
      provider.state.hold = async () => {};
      await core.stop();
    }
  },
  120_000,
);

liveTest(
  "the other person's World does the same over its own ssh login, and a revoke ends it",
  async () => {
    const host = await readShareHostKey(
      (argv, timeoutMs) => runBounded(argv, { timeoutMs }),
      at,
    );
    if (host.kind !== "ok") throw new Error("no host key");
    const pair = await acceptedPair({
      login: shareLoginArgv("docker", shareId),
      hostKey: host.stdout.trim(),
      loginKey: (await readFile(join(root, "key.pub"), "utf8")).trim(),
    });
    const box = coreHostForProfile(
      {
        id: "shared",
        label: "shared",
        type: "container",
        runtime: "herdr-core",
        container_engine: "docker",
        share_id: shareId,
        share_access: "shared-account",
        share_role: "recipient",
        share_uid: pair.uid,
        core_session: "default",
        core_state_dir: "",
        auto_connect: false,
      } as Parameters<typeof coreHostForProfile>[0],
      { sharedRoutes: pair.b.sharing.routes },
    );
    let gone: Promise<void> | undefined;
    const argvs: string[] = [];
    const brokers = createRunBrokers({
      start(argv) {
        argvs.push(argv.join(" "));
        const relay = startLoginProcess(withAgent(argv));
        gone = relay.gone;
        return relay;
      },
      send: provider.send,
      scheduler: systemScheduler,
      terminal: () => "live",
    });
    provider.seen.length = 0;
    const run = await brokers.open({
      at: { connection_id: "shared", generation: 1 },
      adapter: claudeSharedRun,
      name: "Claude Code",
      token: () => ({ kind: "api_key", value: TOKEN }),
      allowed: () => true,
      commandArgv: (argv) => box.openArgv!(argv),
    });
    run.started("t1");
    expect(argvs.join()).toStartWith("ssh ");
    expect(argvs.join()).not.toContain(TOKEN);
    const claude = await inside(
      [
        "env",
        "-i",
        `HOME=${PAIR_BOX.home}`,
        `PATH=${PAIR_BOX.path}`,
        ...Object.entries(run.env).map(([key, value]) => `${key}=${value}`),
        ...["claude", "-p", "--output-format", "stream-json", "--verbose"],
      ],
      "Say hello",
    );
    expect(claude.code).toBe(0);
    expect(claude.stdout).toContain(provider.state.text);
    expect(claude.stdout).not.toContain(TOKEN);
    expect(provider.seen[0]?.headers.get("x-api-key")).toBe(TOKEN);
    expect((await scan([TOKEN])).found).toEqual([[]]);

    const share = pair.shareOf(pair.a);
    await pair.a.sharing.commands.submit({
      id: "c-revoke",
      field: "revoke",
      uid: pair.uid,
      revision: share.revision,
      container: "archive",
      confirmed: false,
    });
    await gone;
    await brokers.stop();
    const calls = provider.seen.length;
    const late = await asBox(
      `curl -s -o /dev/null -w '%{http_code}' -X POST -d '{}' -H 'x-api-key: ${Object.values(run.env).find((each) => each.startsWith("world-run-"))}' ${Object.values(run.env)[0]}/v1/messages`,
    );
    expect(late.stdout).toBe("000");
    expect(provider.seen).toHaveLength(calls);
  },
  120_000,
);
