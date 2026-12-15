/**
 * Two people's Worlds on one fake tailnet (openspec share-world, D14): real
 * share commands, admission and stores on both sides, with Tailscale, the
 * container engine and the profile service faked. The listener is faked too,
 * unless a test asks for `loopback`: then the real one runs on ports the
 * system chooses, and the fake tailnet only says whose each address is.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeWorldKeys } from "../../keys/testing/keys";
import type { Person } from "../../../../../shared/shareTasks";
import {
  type ContainerCoreConnectionProfile,
  coreSessionPlace,
} from "../../../connections/container-profile";
import type { PublicCoreConnectionProfile } from "../../../connections/profiles";
import { ContainerGone } from "../../../containers/placement";
import { shareHostKeyArgv } from "../../../containers/share-container";
import {
  ADD_LOGIN_SCRIPT,
  type KeyRun,
  REMOVE_LOGIN_SCRIPT,
} from "../../../containers/share-keys";
import { shareHostProfile } from "../../../features/containers/share-host";
import type { SharesPort } from "../../../storage/share-store";
import type { IdentityAdapter, PeerIdentity } from "../../identity/identity";
import { connectLogin } from "../../login/connect";
import type { StartLogin } from "../../login/process";
import { bunPeerServe, type PeerServe } from "../../peer/listener";
import { PEER_LIMITS } from "../../peer/protocol";
import { memoryShares } from "../../peer/testing/shares";
import { fakeScheduler } from "../../testing/container";
import { HOST_KEY } from "../../testing/keys";
import { createSharing, type SharingPorts } from "../compose";

export const DEV_A_ADDRESS = "198.51.100.1";
export const DEV_B_ADDRESS = "198.51.100.2";
/** The engine's id of the container World's host was added for. */
export const SHARED_INSTANCE = "a".repeat(64);
export const SHARED = shareHostProfile(
  "docker",
  "demo",
  "shared-account",
  SHARED_INSTANCE,
);
/** The target an invitation to Dev A's running container names. */
export const SHARED_TARGET = {
  generation: 1,
  containerId: SHARED_INSTANCE,
} as const;
export const PEOPLE: Record<string, Person> = {
  [DEV_A_ADDRESS]: { world: "worlddeva", name: "Dev A" },
  [DEV_B_ADDRESS]: { world: "worlddevb", name: "Dev B" },
};

type Network = Pick<SharingPorts, "serve" | "send" | "connectLogin">;

/** Who owns each address, and what listens there. */
export function fakeTailnet(options: { loopback?: boolean } = {}) {
  const nodes = new Map<string, PeerIdentity>([
    [DEV_A_ADDRESS, { login: "dev-a@example.test", node: "nDevA1" }],
    [DEV_B_ADDRESS, { login: "dev-b@example.test", node: "nDevB1" }],
  ]);
  const listening = new Map<string, Parameters<PeerServe>[0]["handle"]>();
  /** The real loopback port behind each address and port. */
  const real = new Map<string, number>();
  /** Computers whose Tailscale is stopped. */
  const down = new Set<string>();
  const STOPPED = { ok: false, why: "Tailscale isn't running." } as const;
  /** Each call that crossed, as the other side received it. */
  const sent: { from: string; to: string; path: string; status: number }[] = [];
  /** Replies held back until released: the next call whose path includes the key. */
  const held = new Map<string, Promise<void>>();
  /** Holds the next reply to a call whose path includes `part`; returns its release. */
  const hold = (part: string) => {
    let release = () => {};
    held.set(
      part,
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    return () => release();
  };

  const faked = (address: string): Network => ({
    serve: ({ hostname, port, handle }) => {
      const given = port || 4100;
      listening.set(`${hostname}:${given}`, handle);
      return {
        port: given,
        stop: async () => void listening.delete(`${hostname}:${given}`),
      };
    },
    send: async ({ address: to, port, path, body }) => {
      const handle = listening.get(`${to}:${port}`);
      if (!handle) throw new Error("ECONNREFUSED");
      const reply = await handle(
        new Request(`http://${to}:${port}${path}`, { method: "POST", body }),
        address,
        () => false,
      );
      if (!reply) throw new Error("that call answered nothing");
      sent.push({ from: address, to, path, status: reply.status });
      const text = await reply.text();
      for (const [part, until] of held)
        if (path.includes(part)) {
          held.delete(part);
          await until;
        }
      return { status: reply.status, text };
    },
    connectLogin: () => Promise.reject(new Error("no login on this tailnet")),
  });

  /** Real connections; who dials is told by the port dialled through. */
  const loopback = (
    address: string,
    scheduler: SharingPorts["scheduler"],
  ): Network => {
    const { serve, send } = faked(address);
    const realPort = (to: string, port: number) => {
      const found = real.get(`${to}:${port}`);
      if (found === undefined) throw new Error("ECONNREFUSED");
      return found;
    };
    const dial = connectLogin(scheduler, PEER_LIMITS.timeoutMs);
    return {
      send,
      serve({ hostname, port, handle }) {
        const fake = serve({ hostname, port, handle });
        const name = `${hostname}:${fake.port}`;
        // Only the other computer dials in these tests.
        const [caller = null] = [...nodes.keys()].filter(
          (each) => each !== address,
        );
        const server = bunPeerServe({
          hostname: "127.0.0.1",
          port: 0,
          handle: (request, _loopback, upgrade) =>
            handle(request, caller, upgrade),
        });
        real.set(name, server.port);
        return {
          port: fake.port,
          async stop() {
            real.delete(name);
            await Promise.all([fake.stop(), server.stop()]);
          },
        };
      },
      connectLogin: async ({ address: to, port, path }, start) =>
        dial({ address: "127.0.0.1", port: realPort(to, port), path }, start),
    };
  };

  const at = (address: string, scheduler = fakeScheduler()) => {
    const identity: IdentityAdapter = {
      async self() {
        const node = nodes.get(address);
        return node && !down.has(address)
          ? { ok: true, value: { node: node.node, addresses: [address] } }
          : STOPPED;
      },
      async whois(of) {
        const node = nodes.get(of);
        return node && !down.has(address) ? { ok: true, value: node } : STOPPED;
      },
      async locate(node) {
        const found = [...nodes].find(([, each]) => each.node === node);
        return found && !down.has(address)
          ? { ok: true, value: { ...found[1], address: found[0] } }
          : STOPPED;
      },
      status: async () => ({ state: "ready", detail: "", version: null }),
    };
    return {
      identity,
      ...(options.loopback ? loopback(address, scheduler) : faked(address)),
    };
  };
  return { at, nodes, listening, real, down, sent, hold };
}

/** The shared container's two key files, as its image keeps them. */
export function fakeShareKeys() {
  const box = {
    running: true,
    hostKey: HOST_KEY,
    /** Its outbound network, as the engine's label says (D11). */
    network: "none" as "none" | "internet",
    /** `authorized_keys`, whose first line the container started with. */
    logins: ["ssh-ed25519 AAAA started-with"],
    /** The exact commands asked for. */
    asked: [] as string[][],
  };
  const ok = (stdout = "") => ({
    stdout,
    stderr: "",
    code: box.running ? 0 : 1,
  });
  const run: KeyRun = async (argv, { input = "" }) => {
    box.asked.push([...argv]);
    const line = input.trimEnd();
    if (!box.running) return ok();
    if (argv.join(" ") === shareHostKeyArgv("docker", "demo").join(" "))
      return ok(`${box.hostKey} host\n`);
    if (argv.at(-1) === ADD_LOGIN_SCRIPT) {
      if (!box.logins.includes(line)) box.logins.push(line);
    } else if (argv.at(-1) === REMOVE_LOGIN_SCRIPT)
      box.logins = box.logins.filter((each) => !each.endsWith(` ${line}`));
    else throw new Error("an unknown engine command");
    return ok();
  };
  return { box, run };
}

/** A share container's profile as the profile service lists it. */
const publicShareHost = (
  profile: ContainerCoreConnectionProfile,
): PublicCoreConnectionProfile => {
  const { session, stateDir } = coreSessionPlace(profile);
  return {
    ...profile,
    core_session: session,
    core_state_dir: stateDir,
    read_only: false,
  };
};

/** The profile service, as far as shared hosts use it. */
function fakeProfiles(initial: ContainerCoreConnectionProfile[]) {
  const profiles = initial.map(publicShareHost);
  const connects: string[] = [];
  return {
    profiles,
    connects,
    catalogue: {
      coreList: () => profiles,
      async create(profile: ContainerCoreConnectionProfile) {
        profiles.push(publicShareHost(profile));
        connects.push(profile.id);
      },
      connect: async (id: string) => void connects.push(id),
      async remove(id: string) {
        const at = profiles.findIndex((each) => each.id === id);
        if (at >= 0) profiles.splice(at, 1);
      },
    },
  };
}

/** One person's World on the tailnet; Dev A's holds the shared container. */
export function shareWorld(
  tailnet: ReturnType<typeof fakeTailnet>,
  address: string,
  ports: Pick<SharingPorts, "ledger" | "publish" | "enabled"> & {
    questions?: Partial<SharingPorts["questions"]>;
    instance?: SharingPorts["instance"];
    startLogin?: StartLogin;
    /** The store a World restarting over it reads; a new one otherwise. */
    shares?: SharesPort;
    /** World's own SSH key; a stand-in that reaches no agent otherwise. */
    keys?: SharingPorts["keys"];
  },
) {
  const scheduler = fakeScheduler();
  const shares = ports.shares ?? memoryShares();
  const logs: string[] = [];
  /** What the engine was asked, with whether the share was already revoked. */
  const engine: string[] = [];
  /** The containers the engine really stopped or removed, by the id named. */
  const ended: string[] = [];
  const faults = {
    engine: false,
    gone: false,
    /** Called at each stop or removal, which waits for what it returns. */
    stall: null as (() => Promise<void>) | null,
  };
  /** The container the engine has under the share's name now; null when none. */
  const instance = { id: SHARED_INSTANCE as string | null };
  let runsChanged = 0;
  const clock = { now: 0 };
  const letters = { changed: 0 };
  const person = { current: PEOPLE[address] ?? null };
  const keys = fakeShareKeys();
  const hosts = fakeProfiles(address === DEV_A_ADDRESS ? [SHARED] : []);
  const sharing = createSharing({
    startLogin: () => {
      throw new Error("no login starts in this test");
    },
    ...tailnet.at(address, scheduler),
    ...ports,
    shares,
    scheduler,
    lettersChanged: () => void (letters.changed += 1),
    now: () => clock.now,
    profiles: hosts.catalogue,
    person: async () => person.current,
    engineRun: keys.run,
    networkOf: () => keys.box.network,
    makeFolder: () => mkdtempSync(join(tmpdir(), "hw-share-route-")),
    keys: ports.keys ?? fakeWorldKeys(),
    async containers(method, { engine: id, name, id: chosen }) {
      engine.push(
        `${method} ${id} ${name} ${shares.list().map(({ state }) => state)}`,
      );
      if (faults.stall) await faults.stall();
      if (faults.gone) throw new ContainerGone();
      if (faults.engine) throw new Error("synthetic engine failure");
      // As the real service: a container made again under the name is
      // another, and the one named is gone (`requireSameContainer`).
      if (chosen && chosen !== instance.id)
        throw new ContainerGone("made again since");
      ended.push(chosen ?? name);
      return { ok: true };
    },
    questions: {
      open: () => [],
      close: async () => {},
      ...ports.questions,
    },
    runsChanged: () => void (runsChanged += 1),
    instance: ports.instance ?? (() => instance.id),
    log: (message) => logs.push(message),
  });
  // World publishes its connection to the container: invitations can go there.
  if (address === DEV_A_ADDRESS)
    sharing.eligibility([
      { connection_id: SHARED.id, generation: SHARED_TARGET.generation },
    ]);
  return {
    /** How often shared runs were told to look again. */
    runsChanged: () => runsChanged,
    sharing,
    shares,
    scheduler,
    logs,
    engine,
    ended,
    instance,
    faults,
    clock,
    person,
    letters,
    container: keys.box,
    profiles: hosts.profiles,
    connects: hosts.connects,
  };
}
