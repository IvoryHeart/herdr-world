/**
 * Two Worlds with one accepted share for login tests (openspec share-world,
 * task 3.1): both run in this process, with the real peer listener,
 * WebSocket, relay and child processes over loopback. Only Tailscale, the
 * container engine and the profile service are faked.
 */
import { connect, type Socket } from "node:net";
import type { ShareScope } from "../../../../../shared/shareGrants";
import { WorldLedger } from "../../../world/world-ledger";
import {
  DEV_A_ADDRESS,
  DEV_B_ADDRESS,
  fakeTailnet,
  SHARED,
  SHARED_TARGET,
  shareWorld,
} from "../../grants/testing/worlds";
import type { WorldKeys } from "../../keys/world-keys";
import { parseInvite } from "../../peer/protocol";
import { HOST_KEY, LOGIN_KEY } from "../../testing/keys";
import { type StartLogin, startLoginProcess } from "../process";

export const DEV_A = "dev-a@example.test";
export const DEV_B = "dev-b@example.test";

const stops: (() => Promise<void>)[] = [];
/** Stops every World made since; a test file runs it after each test. */
export async function stopPairs(): Promise<void> {
  for (const stop of stops.splice(0)) await stop();
}

export type PairOptions = {
  scopes?: ShareScope[];
  loginKey?: string | null;
  /** What stands in for the container's `sshd -i`: by default, an echo. */
  login?: readonly string[];
  hostKey?: string;
  /** Dev B's World's own SSH key; a stand-in by default. */
  keys?: WorldKeys;
};

/** Two Worlds with one accepted share, and every login process started. */
export async function acceptedPair({
  scopes = ["join"],
  loginKey = LOGIN_KEY,
  login = ["/bin/cat"],
  hostKey = HOST_KEY,
  keys,
}: PairOptions = {}) {
  const tailnet = fakeTailnet({ loopback: true });
  const started: { argv: string[]; gone: Promise<void> }[] = [];
  let begun = Promise.withResolvers<void>();
  const startLogin: StartLogin = (argv) => {
    const end = startLoginProcess(login);
    started.push({ argv: [...argv], gone: end.gone });
    begun.resolve();
    begun = Promise.withResolvers();
    return end;
  };
  const world = (address: string, own?: WorldKeys) => {
    const ledger = new WorldLedger("/synthetic/ledger.json", {
      persist: false,
    });
    const made = shareWorld(tailnet, address, {
      ledger: () => ledger,
      publish: () => {},
      startLogin,
      ...(own ? { keys: own } : {}),
    });
    stops.push(() => made.sharing.stop());
    return { ledger, ...made };
  };
  const a = world(DEV_A_ADDRESS);
  const b = world(DEV_B_ADDRESS, keys);
  a.container.hostKey = hostKey;
  const offer = await a.sharing.commands.submit({
    id: "c-create",
    field: "create",
    connectionId: SHARED.id,
    ...SHARED_TARGET,
    person: DEV_B,
    scopes,
    network: "none",
  });
  const invite = parseInvite(offer.invite ?? "");
  if (!invite) throw new Error("no invitation");
  await Promise.all([a.sharing.start(), b.sharing.start()]);
  const answer = await b.sharing.commands.submit({
    id: "c-accept",
    field: "accept",
    invite,
    person: DEV_A,
    loginKey,
  });
  if (answer.state !== "stored") throw new Error(answer.detail);
  await b.sharing.hostsSettled();
  const { uid } = invite;
  const shareOf = (of: typeof a) => {
    const share = of.shares.get(uid);
    if (!share) throw new Error("no share");
    return share;
  };
  /** The port Dev B's own `ssh` is told to use. */
  const port = async () => {
    const { command } = await b.sharing.routes.open(uid);
    return Number(
      command.find((each) => each.startsWith("Port="))?.slice("Port=".length),
    );
  };
  const dial = async () => new Client(await port());
  return {
    a,
    b,
    uid,
    tailnet,
    started,
    nextStart: () => begun.promise,
    shareOf,
    port,
    dial,
  };
}

/** A local connection as `ssh` makes one. */
export class Client {
  readonly socket: Socket;
  readonly closed: Promise<void>;
  private got = Buffer.alloc(0);
  private waiting: (() => void) | null = null;
  constructor(port: number) {
    this.socket = connect({ host: "127.0.0.1", port });
    this.socket.on("error", () => {});
    this.socket.on("data", (bytes: Buffer) => {
      this.got = Buffer.concat([this.got, bytes]);
      this.waiting?.();
    });
    this.closed = new Promise((resolve) =>
      this.socket.once("close", () => resolve()),
    );
  }
  send(bytes: string | Uint8Array) {
    this.socket.write(bytes);
  }
  /** Resolves with exactly the next `length` bytes. */
  async read(length: number): Promise<Buffer> {
    while (this.got.length < length)
      await new Promise<void>((resolve) => {
        this.waiting = resolve;
      });
    const read = this.got.subarray(0, length);
    this.got = this.got.subarray(length);
    return read;
  }
  /** Says a line and waits for an echoing program to say it back. */
  async echo(text: string) {
    this.send(text);
    const back = (await this.read(text.length)).toString();
    if (back !== text) throw new Error(`heard ${back}, not ${text}`);
  }
}

export type AcceptedPair = Awaited<ReturnType<typeof acceptedPair>>;
