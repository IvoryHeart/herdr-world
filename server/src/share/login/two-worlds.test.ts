/**
 * Dev B opens Dev A's container from their own World, over the real peer
 * listener, WebSocket, relay and child processes (`testing/pair.ts`). A
 * program that echoes stands in for `sshd -i`; `two-worlds.live.test.ts`
 * runs the real one.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { shareLoginArgv } from "../../containers/share-container";
import { shareLoginWord } from "../../containers/share-keys";
import {
  DEV_A_ADDRESS,
  DEV_B_ADDRESS,
  SHARED_INSTANCE,
} from "../grants/testing/worlds";
import { HOST_KEY, LOGIN_KEY, OTHER_LOGIN_KEY } from "../testing/keys";
import { LOGINS_PER_SHARE } from "./logins";
import {
  type AcceptedPair,
  acceptedPair,
  DEV_B,
  type PairOptions,
  stopPairs,
} from "./testing/pair";

afterEach(stopPairs);

describe("a person with join opens the container from their own World", () => {
  test("their bytes reach the one fixed command and back, and it ends when they leave", async () => {
    const pair = await acceptedPair();
    const { a, b, uid, started } = pair;
    const client = await pair.dial();
    await client.echo("SSH-2.0-synthetic");
    // Nothing of the request is in the command: it is the stored share's,
    // aimed at the very container World's host names (R2-C2).
    expect(started.map(({ argv }) => argv)).toEqual([
      shareLoginArgv("docker", "demo", SHARED_INSTANCE),
    ]);
    expect(a.container.logins.at(-1)).toBe(
      `${LOGIN_KEY} ${shareLoginWord(uid)}`,
    );
    // Both Worlds hold the same two public keys and each other's name.
    for (const world of [a, b])
      expect(pair.shareOf(world).grant).toMatchObject({
        loginKey: LOGIN_KEY,
        hostKey: HOST_KEY,
      });
    expect(pair.shareOf(a).grant.member?.name).toBe("Dev B");
    expect(pair.shareOf(b).grant.member?.name).toBe("Dev A");
    // Dev B's World has a host for it, which names the share and no address.
    expect(b.profiles).toMatchObject([
      { share_role: "recipient", share_uid: uid, share_id: "demo" },
    ]);
    expect(JSON.stringify(b.profiles)).not.toMatch(/198\.51|nDev|4100/);
    client.socket.destroy();
    await started[0]?.gone;
  });

  test("more than either side may keep passes through whole, each way", async () => {
    const pair = await acceptedPair();
    const client = await pair.dial();
    const sent = Buffer.alloc(3 * 1024 * 1024);
    for (let at = 0; at < sent.length; at += 4) sent.writeUInt32BE(at, at);
    client.send(sent);
    const back = await client.read(sent.length);
    expect(Bun.hash(back)).toBe(Bun.hash(sent));
    client.socket.destroy();
    await pair.started[0]?.gone;
  });

  test("the program ending ends the connection, with its last words", async () => {
    const pair = await acceptedPair({
      login: ["/bin/sh", "-c", "read -r line; printf 'bye %s' \"$line\""],
    });
    const client = await pair.dial();
    client.send("now\n");
    expect((await client.read(7)).toString()).toBe("bye now");
    await client.closed;
    await pair.started[0]?.gone;
  });

  test("logins at once are bounded, and one that ends makes room", async () => {
    const pair = await acceptedPair();
    const clients = [];
    for (let n = 0; n < LOGINS_PER_SHARE; n++) {
      const client = await pair.dial();
      await client.echo("hello");
      clients.push(client);
    }
    const more = await pair.dial();
    await more.closed;
    expect(pair.started).toHaveLength(LOGINS_PER_SHARE);
    clients[0]?.socket.destroy();
    await pair.started[0]?.gone;
    const next = await pair.dial();
    await next.echo("hello");
  });
});

describe("what never opens it", () => {
  test("every refusal is plain in Dev B's World, and starts nothing in Dev A's", async () => {
    const cases: [string, PairOptions, (pair: AcceptedPair) => unknown][] = [
      ["hasn't let you open", { scopes: ["ask"] }, () => {}],
      [
        "Tailscale isn't running",
        {},
        ({ tailnet }) => tailnet.down.add(DEV_B_ADDRESS),
      ],
      [
        "doesn't belong to",
        {},
        ({ tailnet }) =>
          tailnet.nodes.set(DEV_A_ADDRESS, {
            login: "dev-c@example.test",
            node: "nDevA1",
          }),
      ],
    ];
    for (const [why, options, change] of cases) {
      const pair = await acceptedPair(options);
      change(pair);
      await expect(pair.port()).rejects.toThrow(why);
      expect(pair.started).toEqual([]);
    }
  });

  test("a share without this World's key is given it before the first login, in history", async () => {
    const pair = await acceptedPair({ loginKey: null });
    expect(pair.shareOf(pair.b).grant.loginKey).toBeNull();
    const client = await pair.dial();
    await client.echo("hello");
    expect(pair.shareOf(pair.a).grant.loginKey).toBe(LOGIN_KEY);
    expect(pair.shareOf(pair.b).grant.loginKey).toBe(LOGIN_KEY);
    expect(
      pair.b.ledger
        .get()
        .changes.map(({ summary }) => summary)
        .join("\n"),
    ).toContain("Gave dev-a");
  });

  test("Dev A's World refuses by itself, whatever Dev B's World believes", async () => {
    const cases: Record<string, (pair: AcceptedPair) => unknown> = {
      "another person's computer": ({ tailnet }) =>
        tailnet.nodes.set(DEV_B_ADDRESS, {
          login: "dev-c@example.test",
          node: "nDevB1",
        }),
      "the person's other computer": ({ tailnet }) =>
        tailnet.nodes.set(DEV_B_ADDRESS, { login: DEV_B, node: "nDevB2" }),
      "a container that isn't running": ({ a }) => {
        a.container.running = false;
      },
      "a lowered scope": ({ a, shareOf, uid }) =>
        a.sharing.commands.submit({
          id: "c-scopes",
          field: "scopes",
          uid,
          revision: shareOf(a).revision,
          scopes: ["ask"],
        }),
    };
    const said: Record<string, string> = {
      "a container that isn't running":
        "The shared container isn't running; ask them to start it.",
      "a lowered scope": "What they share with you doesn't allow that.",
    };
    for (const [why, change] of Object.entries(cases)) {
      const pair = await acceptedPair();
      await change(pair);
      const client = await pair.dial();
      await client.closed;
      expect([why, pair.started]).toEqual([why, []]);
      expect(pair.b.logs.join()).toContain("didn't start");
      // Only the invited person on their own computer is told why.
      expect([why, pair.b.sharing.published()[0]?.problem]).toEqual([
        why,
        said[why],
      ]);
    }
  });
});

test("Dev B reads why a login was refused, until one works", async () => {
  const pair = await acceptedPair();
  const problem = () => pair.b.sharing.published()[0]?.problem;
  pair.a.container.running = false;
  await (await pair.dial()).closed;
  expect(problem()).toBe(
    "The shared container isn't running; ask them to start it.",
  );
  pair.a.container.running = true;
  await (await pair.dial()).echo("back");
  expect(problem()).toBeUndefined();
});

describe("what ends a login at once", () => {
  async function open() {
    const pair = await acceptedPair();
    const client = await pair.dial();
    await client.echo("working");
    return { ...pair, client };
  }
  const over = async ({
    client,
    started,
  }: Awaited<ReturnType<typeof open>>) => {
    await client.closed;
    await Promise.all(started.map(({ gone }) => gone));
  };

  test("a revoke, which also leaves nothing that could let them in again", async () => {
    const pair = await open();
    const { a, b, uid } = pair;
    await a.sharing.commands.submit({
      id: "c-revoke",
      field: "revoke",
      uid,
      revision: pair.shareOf(a).revision,
      container: "archive",
      confirmed: false,
    });
    await over(pair);
    expect(pair.shareOf(a).grant.loginKey).toBeNull();
    const again = await pair.dial();
    await again.closed;
    expect(pair.started).toHaveLength(1);
    // Dev B's World learns of it; its host stays and says why.
    await b.scheduler.fire();
    await b.sharing.hostsSettled();
    await expect(pair.port()).rejects.toThrow("no longer shares");
    expect(b.profiles).toHaveLength(1);
  });

  test("a revoke whose container won't stop still takes their key out of it", async () => {
    const pair = await open();
    const { a, uid } = pair;
    a.faults.engine = true;
    await a.sharing.commands.submit({
      id: "c-revoke",
      field: "revoke",
      uid,
      revision: pair.shareOf(a).revision,
      container: "archive",
      confirmed: false,
    });
    await over(pair);
    expect(a.container.logins.join()).not.toContain(uid);
    expect(a.container.logins).toHaveLength(1);
  });

  test("losing join, which stops the container too", async () => {
    const pair = await open();
    const { a, uid } = pair;
    const change = await a.sharing.commands.submit({
      id: "c-scopes",
      field: "scopes",
      uid,
      revision: pair.shareOf(a).revision,
      scopes: ["ask"],
    });
    expect(change).toMatchObject({
      state: "stored",
      detail: expect.stringContaining("the container was stopped"),
    });
    await over(pair);
    expect(a.container.logins.join()).not.toContain(uid);
  });

  test("a key other than this World's own is replaced before the next login, which then is the only one", async () => {
    const pair = await open();
    const { a, b, uid } = pair;
    const given = await b.sharing.commands.submit({
      id: "c-key",
      field: "login_key",
      uid,
      revision: pair.shareOf(b).revision,
      loginKey: OTHER_LOGIN_KEY,
    });
    expect(given.state).toBe("stored");
    await over(pair);
    expect(pair.shareOf(a).grant.loginKey).toBe(OTHER_LOGIN_KEY);
    // A restarted World's key: World gives its own again before it logs in.
    const client = await pair.dial();
    await client.echo("again");
    expect(pair.shareOf(a).grant.loginKey).toBe(LOGIN_KEY);
    expect(a.container.logins.filter((line) => line.includes(uid))).toEqual([
      `${LOGIN_KEY} ${shareLoginWord(uid)}`,
    ]);
  });

  test("Dev A's Tailscale stopping, or their World", async () => {
    const signedOut = await open();
    signedOut.tailnet.down.add(DEV_A_ADDRESS);
    await signedOut.a.scheduler.fire();
    await over(signedOut);
    expect(signedOut.a.sharing.published()[0]?.problem).toBe(
      "Tailscale isn't running.",
    );
    const stopping = await open();
    await stopping.a.sharing.stop();
    await over(stopping);
    expect(stopping.tailnet.real.size).toBe(0);
  });

  test("Dev B leaving, which takes the host away and refuses the next call", async () => {
    const pair = await open();
    const { a, b, uid } = pair;
    const left = await b.sharing.commands.submit({
      id: "c-leave",
      field: "leave",
      uid,
      revision: pair.shareOf(b).revision,
    });
    expect(left).toEqual({ id: "c-leave", state: "stored", uid });
    await over(pair);
    expect(b.profiles).toEqual([]);
    expect(a.sharing.published()[0]).toMatchObject({
      state: "revoked",
      grant: "revoked",
    });
    expect(a.container.logins).toHaveLength(1);
    // Nothing Dev B started may run on beside Dev A's next run.
    expect(a.engine).toEqual([
      "world.containers.stop docker herdr-world-share-demo revoked",
    ]);
    expect(a.ledger.get().changes.at(-1)).toMatchObject({
      actor: { label: DEV_B },
      summary: expect.stringContaining("Left container demo"),
    });
  });
});
