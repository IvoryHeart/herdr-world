/**
 * Two people's Worlds on one in-memory direct network (openspec share-world,
 * D14): real share commands, endpoints, admission, streams and stores on
 * both sides, with the network, the container engine and the profile service
 * faked. Each World has its own fixed secret key, so its endpoint id is
 * known in advance; `sent` lists each call that crossed, by its path.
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
import type { StartLogin } from "../../login/process";
import type {
  DirectConnection,
  DirectNet,
  DirectStream,
} from "../../net/direct-net";
import { fakeDirectNet, fakeEndpointId } from "../../net/testing/fake-net";
import { memoryShares } from "../../peer/testing/shares";
import { readFrame, writeFrame } from "../../peer/wire";
import { fakeScheduler } from "../../testing/container";
import { HOST_KEY } from "../../testing/keys";
import { createSharing, type SharingPorts } from "../compose";

export const DEV_A_WORLD = "dev-a";
export const DEV_B_WORLD = "dev-b";
/** A third World, which was never invited. */
export const DEV_C_WORLD = "dev-c";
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
  [DEV_A_WORLD]: { world: "worlddeva", name: "Dev A" },
  [DEV_B_WORLD]: { world: "worlddevb", name: "Dev B" },
  [DEV_C_WORLD]: { world: "worlddevc", name: "Dev C" },
};

/** Each World's fixed secret key, and so its endpoint id. */
export const keyOf = (name: string) =>
  new TextEncoder().encode(name.padEnd(32, "-").slice(0, 32));
export const endpointOf = (name: string) => fakeEndpointId(keyOf(name));

/** The path a stream's first frame names, if it is a call's request. */
function pathOf(bytes: Uint8Array): string | null {
  try {
    const said = JSON.parse(new TextDecoder().decode(bytes.subarray(4)));
    return typeof said?.path === "string" ? said.path : null;
  } catch {
    return null;
  }
}

/** One in-memory network for any number of Worlds. */
export function fakeNetwork() {
  const fake = fakeDirectNet();
  const names = new Map(
    [DEV_A_WORLD, DEV_B_WORLD, DEV_C_WORLD].map((name) => [
      endpointOf(name),
      name,
    ]),
  );
  /** Each call that crossed: which World called which, and its path. */
  const sent: { from: string; to: string; path: string }[] = [];
  /** Replies held back until released: the next call whose path includes the key. */
  const held = new Map<string, Promise<void>>();
  const hold = (part: string) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    held.set(part, promise);
    return () => resolve();
  };
  const tapStream = (
    stream: DirectStream,
    from: string,
    to: string,
  ): DirectStream => {
    let path: string | null = null;
    let waited = false;
    return {
      ...stream,
      async write(bytes) {
        if (path === null) {
          path = pathOf(bytes) ?? "";
          sent.push({ from, to, path });
        }
        await stream.write(bytes);
      },
      async read(limit) {
        if (!waited && path)
          for (const [part, until] of held)
            if (path.includes(part)) {
              held.delete(part);
              waited = true;
              await until;
            }
        waited = true;
        return stream.read(limit);
      },
    };
  };
  const tapped = (name: string): DirectNet => ({
    async bind(secretKey, listening) {
      const endpoint = await fake.net.bind(secretKey, listening);
      return {
        ...endpoint,
        id: endpoint.id,
        incoming: () => endpoint.incoming(),
        listen: (on) => endpoint.listen(on),
        close: () => endpoint.close(),
        async dial(to): Promise<DirectConnection> {
          const connection = await endpoint.dial(to);
          return {
            ...connection,
            remote: connection.remote,
            accept: () => connection.accept(),
            close: () => connection.close(),
            open: async () =>
              tapStream(await connection.open(), name, names.get(to) ?? to),
          };
        },
      };
    },
  });
  /** Worlds whose network is down, by name. */
  const down = {
    add: (name: string) => void fake.down.add(endpointOf(name)),
    delete: (name: string) => void fake.down.delete(endpointOf(name)),
    clear: () => fake.down.clear(),
  };
  /** Whether the World's endpoint takes connections now. */
  const listening = (name: string) => fake.isListening(endpointOf(name));
  const bound = (name: string) => fake.isBound(endpointOf(name));
  const at = (name: string): NetworkPlace => {
    const failing = { net: null as string | null };
    return {
      failing,
      net: async () =>
        failing.net
          ? { ok: false, why: failing.net }
          : { ok: true, value: tapped(name) },
      key: async () => ({ ok: true, value: keyOf(name) }),
    };
  };
  return { at, sent, hold, down, listening, bound, dials: fake.dials };
}

export type FakeNetwork = ReturnType<typeof fakeNetwork>;

/** Where one World reaches the network: its library and its key. */
export type NetworkPlace = Pick<SharingPorts, "net" | "key"> & {
  /** Set to make loading the network fail with that reason. */
  failing: { net: string | null };
};
/** Any network Worlds meet on: the in-memory one, or a real one in a live test. */
export type ShareNetwork = { at(name: string): NetworkPlace };

/**
 * One call made from a World's own key, whatever that World's sharing
 * believes: the reply's status and body as the other World sent them.
 */
export async function callAs(
  network: FakeNetwork,
  from: string,
  to: string,
  path: string,
  body: unknown = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const net = await network.at(from).net();
  if (!net.ok) throw new Error(net.why);
  const endpoint = await net.value.bind(keyOf(from), false);
  try {
    const connection = await endpoint.dial(endpointOf(to));
    const stream = await connection.open();
    await writeFrame(stream, { path, body });
    await stream.finish();
    const reply = (await readFrame(stream, 1024 * 1024)) as {
      status: number;
      body: Record<string, unknown>;
    };
    connection.close();
    return reply;
  } finally {
    await endpoint.close();
  }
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

/** One person's World on the network; Dev A's holds the shared container. */
export function shareWorld(
  network: ShareNetwork,
  name: string,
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
  const person = { current: PEOPLE[name] ?? null };
  const keys = fakeShareKeys();
  const hosts = fakeProfiles(name === DEV_A_WORLD ? [SHARED] : []);
  const place = network.at(name);
  const sharing = createSharing({
    startLogin: () => {
      throw new Error("no login starts in this test");
    },
    net: place.net,
    key: place.key,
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
  if (name === DEV_A_WORLD)
    sharing.eligibility([
      { connection_id: SHARED.id, generation: SHARED_TARGET.generation },
    ]);
  return {
    /** This World's endpoint id. */
    endpoint: endpointOf(name),
    /** Set to make loading the network fail with that reason. */
    failing: place.failing,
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
