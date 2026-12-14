/**
 * Two people's Worlds on one fake tailnet (openspec share-world, D14): real
 * share commands, admission and stores on both sides, with Tailscale, the
 * listener and the container engine faked.
 */
import { shareHostProfile } from "../../../features/containers/share-host";
import { connectionRecoveryFingerprint } from "../../../connections/profiles";
import { fakeScheduler } from "../../tasks/testing/container";
import type { IdentityAdapter, PeerIdentity } from "../../identity/identity";
import type { PeerServe } from "../../peer/listener";
import { memoryShares } from "../../peer/testing/shares";
import { createSharing, type SharingPorts } from "../compose";

export const DEV_A_ADDRESS = "198.51.100.1";
export const DEV_B_ADDRESS = "198.51.100.2";
export const SHARED = shareHostProfile("docker", "demo", "shared-account");

/** Who owns each address, and what listens there. */
export function fakeTailnet() {
  const nodes = new Map<string, PeerIdentity>([
    [DEV_A_ADDRESS, { login: "dev-a@example.test", node: "nDevA1" }],
    [DEV_B_ADDRESS, { login: "dev-b@example.test", node: "nDevB1" }],
  ]);
  const listening = new Map<string, Parameters<PeerServe>[0]["handle"]>();
  /** Computers whose Tailscale is stopped. */
  const down = new Set<string>();
  const STOPPED = { ok: false, why: "Tailscale isn't running." } as const;
  /** Each call that crossed, as the other side received it. */
  const sent: { from: string; to: string; path: string; status: number }[] = [];

  const at = (address: string) => {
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
    const serve: PeerServe = ({ hostname, port, handle }) => {
      const given = port || 4100;
      listening.set(`${hostname}:${given}`, handle);
      return {
        port: given,
        stop: async () => void listening.delete(`${hostname}:${given}`),
      };
    };
    const send: SharingPorts["send"] = async ({
      address: to,
      port,
      path,
      body,
    }) => {
      const handle = listening.get(`${to}:${port}`);
      if (!handle) throw new Error("ECONNREFUSED");
      const reply = await handle(
        new Request(`http://${to}:${port}${path}`, { method: "POST", body }),
        address,
      );
      sent.push({ from: address, to, path, status: reply.status });
      return { status: reply.status, text: await reply.text() };
    };
    return { identity, serve, send };
  };
  return { at, nodes, listening, down, sent };
}

/** One person's World on the tailnet; Dev A's holds the shared container. */
export function shareWorld(
  tailnet: ReturnType<typeof fakeTailnet>,
  address: string,
  ports: Pick<SharingPorts, "ledger" | "publish"> & {
    questions?: Partial<SharingPorts["questions"]>;
  },
) {
  const scheduler = fakeScheduler();
  const shares = memoryShares();
  const logs: string[] = [];
  /** What the engine was asked, with whether the share was already revoked. */
  const engine: string[] = [];
  const faults = { engine: false };
  const clock = { now: 0 };
  const sharing = createSharing({
    ...tailnet.at(address),
    ...ports,
    shares,
    scheduler,
    now: () => clock.now,
    coreList: () => (address === DEV_A_ADDRESS ? [SHARED] : []),
    async containers(method, { engine: id, name }) {
      engine.push(
        `${method} ${id} ${name} ${shares.list().map(({ state }) => state)}`,
      );
      if (faults.engine) throw new Error("synthetic engine failure");
      return { ok: true };
    },
    questions: {
      open: () => [],
      close: async () => {},
      containerKey: ({ engine: id, shareId }) =>
        connectionRecoveryFingerprint(
          shareHostProfile(id, shareId, "shared-account"),
        ),
      ...ports.questions,
    },
    log: (message) => logs.push(message),
  });
  return { sharing, shares, scheduler, logs, engine, faults, clock };
}
