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
import {
  PAIR_BOX,
  shareExecArgv,
  shareLoginArgv,
} from "../../containers/share-container";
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
import { sharedRunProgram } from "../shared-run-program";
import { brokerFrameReader, KIND } from "./frames";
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

/**
 * One command in the container as one of its accounts: `box`, as either
 * person's terminals and logins run, or a person's own run account.
 */
const inside = async (command: string[], input = "", account = "box") => {
  const result = await runBounded(
    ["docker", "exec", "-i", "-u", account, name, ...command],
    { timeoutMs: 120_000, input },
  );
  return { ...result, stdout: result.stdout.trim() };
};
const asBox = (script: string) => inside(["sh", "-c", `${script} 2>&1`]);
const as = (account: string, script: string) =>
  inside(["sh", "-c", `${script} 2>&1`], "", account);
/** Where each word is in the container, as an account sees it: processes, memory and files. */
async function scan(words: string[], account = "box") {
  const source = await readFile(join(import.meta.dir, "testing/scan.mjs"));
  await inside(["sh", "-c", "cat >/tmp/scan.mjs"], source.toString());
  const backwards = words.map((word) => [...word].reverse().join(""));
  const { stdout, code } = await inside(
    ["node", "/tmp/scan.mjs"],
    backwards.join("\n"),
    account,
  );
  if (code !== 0) throw new Error("the scan failed");
  return JSON.parse(stdout) as {
    processes: number;
    files: number;
    found: string[][];
  };
}
/** Whether a `/proc/<pid>/status` shows that uid and no Linux privilege at all. */
function unprivileged(status: string, uid: string): boolean {
  const field = (name: string) =>
    new RegExp(`^${name}:\\s+(.*)$`, "m").exec(status)?.[1];
  return (
    ["CapInh", "CapPrm", "CapEff", "CapAmb"].every(
      (set) => field(set) === "0000000000000000",
    ) &&
    field("NoNewPrivs") === "1" &&
    field("Uid") === Array(4).fill(uid).join("\t")
  );
}
/** The engine's ids of the container's processes whose command holds `word`, run by that uid. */
const pidsOf = async (uid: number, word: string) =>
  (await Bun.$`docker top ${name} -eo uid,pid,args`.text())
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(
      // The program itself, run directly or by its interpreter; a viewer
      // whose command line only names it later is not it.
      ([owner, , ...args]) =>
        owner === String(uid) && args.slice(0, 2).includes(word),
    )
    .map(([, pid]) => pid!);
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

    // Every ordinary command World runs goes through the image's privilege
    // check, as box or as a person's run account; it refuses root (R3-11).
    for (const [account, uid] of [
      ["box", "10001"],
      ["sharer", "10002"],
      ["guest", "10003"],
    ] as const) {
      const checked = await runBounded(
        shareExecArgv(
          "docker",
          shareId,
          ["cat", "/proc/self/status"],
          false,
          undefined,
          account,
        ),
        { timeoutMs: 30_000 },
      );
      expect([account, unprivileged(checked.stdout, uid)]).toEqual([
        account,
        true,
      ]);
    }
    for (const refused of [
      ["-u", "0", name, PAIR_BOX.exec, "id"],
      ["-u", "box", name, PAIR_BOX.exec, "--login"],
    ]) {
      const result = await runBounded(["docker", "exec", ...refused], {
        timeoutMs: 30_000,
      });
      expect(result.code).toBe(126);
      expect(result.stdout).not.toContain("uid=");
    }
    // Both people's run accounts share the workspace through group box.
    expect(
      (
        await inside(
          [PAIR_BOX.exec, "sh", "-c", "touch /workspace/by-sharer && echo ok"],
          "",
          "sharer",
        )
      ).stdout,
    ).toBe("ok");
    expect(
      (await asBox("echo more >>/workspace/by-sharer && echo ok")).stdout,
    ).toBe("ok");
    expect(
      (await as("guest", `ls ${PAIR_BOX.home}/ || ls /workspace/state`)).code,
    ).not.toBe(0);

    // A stop keeps the key; removing the container ends it for good.
    // Every action but Start names the very container, by the engine's id.
    const call = async (method: string) =>
      containers.handle(`world.containers.${method}`, {
        engine: "docker",
        name,
        id: (
          await Bun.$`docker container inspect --format ${"{{.Id}}"} ${name}`.text()
        ).trim(),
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
      // The run is the sharer's own account's, not box's (D17).
      expect(await pidsOf(10002, "/usr/local/bin/claude")).not.toEqual([]);
      expect(await pidsOf(10001, "/usr/local/bin/claude")).toEqual([]);
      // Only its own account can read where it is and what stands for the token.
      const environment = await as(
        "sharer",
        "cat /proc/[0-9]*/environ | tr '\\0' '\\n' | grep -E '^(ANTHROPIC|CLAUDE_CODE_OAUTH)' | sort -u",
      );
      const placeholder = /world-run-[0-9a-f]{64}/.exec(environment.stdout)![0];
      const address = /ANTHROPIC_BASE_URL=(\S+)/.exec(environment.stdout)![1]!;
      const own = await scan([TOKEN, placeholder], "sharer");
      expect(own.found[0]).toEqual([]);
      // The scan does find what is there.
      expect(own.found[1]).toContain("environment");
      for (const other of ["box", "guest"]) {
        const seen = await scan([TOKEN, placeholder], other);
        expect(seen.processes).toBeGreaterThan(2);
        expect(seen.files).toBeGreaterThan(10);
        expect(seen.found).toEqual([[], []]);
      }
      expect(JSON.stringify(answers)).not.toContain(TOKEN);
      expect(JSON.stringify(answers)).not.toContain(placeholder);

      // The other person's programs, even with the placeholder in hand, are
      // cut before the relay reads a byte: zero provider calls. The run's own
      // account gets an answer from the relay (a wrong placeholder: 401).
      const ask = (account: string, path: string, token: string) =>
        as(
          account,
          `curl -s -o /dev/null -w '%{http_code}' -X POST -d '{"model":"claude-x"}' -H 'authorization: Bearer ${token}' ${address}${path}`,
        ).then(({ stdout }) => stdout);
      expect(await ask("box", "/v1/messages", placeholder)).toBe("000");
      expect(await ask("guest", "/v1/messages", placeholder)).toBe("000");
      expect(await ask("sharer", "/v1/messages", "someone-else")).toBe("401");
      expect(await ask("sharer", "/v1/files", placeholder)).toBe("403");
      expect(provider.seen).toHaveLength(1);

      // The relay itself holds no privilege either (R3-11).
      expect(await pidsOf(10002, PAIR_BOX.modelRelay[1])).toHaveLength(1);
      const relay = /^\/proc\/(\d+)\//m.exec(
        (
          await as(
            "sharer",
            `grep -lz '^${PAIR_BOX.modelRelay[1]}$' /proc/[0-9]*/cmdline`,
          )
        ).stdout,
      )![1]!;
      const status = (await as("sharer", `cat /proc/${relay}/status`)).stdout;
      expect(unprivileged(status, "10002")).toBe(true);

      const over = Promise.withResolvers<void>();
      const unwatch = lease.runtime.watch(() => {
        if (lease.runtime.core.mirror.terminal(terminal)?.state !== "live")
          over.resolve();
      });
      looked.resolve();
      // The run's terminal shows it to the end, then ends with it.
      await over.promise;
      unwatch();
      // The run's end alone ends its relay: this waits until it is gone.
      await inside(["tail", `--pid=${relay}`, "-f", "/dev/null"], "", "sharer");
      expect(await running("model-relay")).toBe(false);
      expect((await scan([TOKEN, placeholder], "sharer")).found).toEqual([
        [],
        [],
      ]);
      // Its private folders went with it.
      expect(
        (await asBox("ls -d /tmp/pair-box-run-* /tmp/pair-box-view-*")).code,
      ).not.toBe(0);
      // The placeholder died with it.
      expect(await ask("sharer", "/v1/messages", placeholder)).toBe("000");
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
    // A login runs its command only through the privilege check (R3-11),
    // as box for what both people share and as guest for its own runs.
    const viaLogin = async (argv: string[]) =>
      runBounded(withAgent(argv), { timeoutMs: 30_000 });
    const boxLogin = await viaLogin(
      await box.openArgv!(["cat", "/proc/self/status"]),
    );
    expect(unprivileged(boxLogin.stdout, "10001")).toBe(true);
    const guestLogin = await viaLogin(
      await box.runArgv!(["cat", "/proc/self/status"]),
    );
    expect(unprivileged(guestLogin.stdout, "10003")).toBe(true);

    let gone: Promise<void> | undefined;
    const argvs: string[] = [];
    /** What World told the relay to start the run with. */
    let started: { env: Record<string, string> } | undefined;
    const brokers = createRunBrokers({
      start(argv) {
        argvs.push(argv.join(" "));
        const relay = startLoginProcess(withAgent(argv));
        gone = relay.gone;
        const frames = brokerFrameReader();
        return {
          ...relay,
          write(bytes) {
            for (const frame of frames(bytes))
              if (frame.kind === KIND.start)
                started = JSON.parse(frame.payload.toString());
            return relay.write(bytes);
          },
        };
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
      runArgv: (argv) => box.runArgv!(argv),
      program: sharedRunProgram(claudeSharedRun, "Say hello"),
    });
    expect(argvs.join()).toStartWith("ssh ");
    expect(argvs.join()).toContain("guest@");
    expect(argvs.join()).not.toContain(TOKEN);
    // What the run's terminal would show, as box: the run's own output.
    const view = run.terminal.argv[PAIR_BOX.runView.length]!;
    const watching = inside([...PAIR_BOX.runView, view]);
    await run.started("t1");
    const shown = await watching;
    expect(shown.code).toBe(0);
    expect(shown.stdout).toContain(provider.state.text);
    expect(shown.stdout).not.toContain(TOKEN);
    expect(provider.seen[0]?.headers.get("x-api-key")).toBe(TOKEN);
    expect(provider.seen[0]?.body).toContain("Say hello");
    const placeholder = started!.env.ANTHROPIC_API_KEY!;
    const address = started!.env.ANTHROPIC_BASE_URL!;
    expect(placeholder).toStartWith("world-run-");
    for (const account of ["box", "sharer", "guest"])
      expect((await scan([TOKEN], account)).found).toEqual([[]]);
    // While the relay still stands, the sharer's own programs and box get
    // nothing from it; the guest account it runs as still reaches it.
    const ask = (account: string) =>
      as(
        account,
        `curl -s -o /dev/null -w '%{http_code}' -X POST -d '{"model":"claude-x"}' -H 'x-api-key: ${placeholder}' ${address}/v1/files`,
      ).then(({ stdout }) => stdout);
    expect(await ask("box")).toBe("000");
    expect(await ask("sharer")).toBe("000");
    expect(await ask("guest")).toBe("403");
    expect(provider.seen).toHaveLength(1);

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
    expect(await ask("guest")).toBe("000");
    expect(provider.seen).toHaveLength(calls);
  },
  120_000,
);
