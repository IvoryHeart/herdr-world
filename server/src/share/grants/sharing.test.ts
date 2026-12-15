import { expect, test } from "bun:test";
import type { LedgerAsk } from "../../world/world-ledger";
import { WorldLedger } from "../../world/world-ledger";
import { parseInvite } from "../peer/protocol";
import { containerInstanceKey } from "../peer/questions";
import type { ShareCommand } from "./command";
import { newShareUid } from "./compose";
import {
  DEV_A_ADDRESS,
  DEV_B_ADDRESS,
  fakeTailnet,
  SHARED,
  SHARED_INSTANCE,
  SHARED_TARGET,
  shareWorld,
} from "./testing/worlds";

const DEV_B = "dev-b@example.test";
const ASK: LedgerAsk = {
  id: "q-1",
  at: 1,
  actor: { label: "Builder", verified: true },
  question: "Which branch?",
  options: [],
  owner_only: false,
  runtimes: [
    containerInstanceKey({
      engine: "docker",
      shareId: SHARED.share_id,
      id: SHARED_INSTANCE,
    }),
  ],
};

function twoWorlds() {
  const tailnet = fakeTailnet();
  const closed: string[] = [];
  const world = (address: string) => {
    const ledger = new WorldLedger("/synthetic/ledger.json", {
      persist: false,
    });
    const count = { published: 0 };
    return {
      ledger,
      count,
      ...shareWorld(tailnet, address, {
        ledger: () => ledger,
        publish: () => void (count.published += 1),
        questions: {
          open: () => [ASK],
          close: async (id, _close, person, recheck) => {
            recheck();
            closed.push(`${id} by ${person}`);
          },
        },
      }),
    };
  };
  return {
    tailnet,
    closed,
    a: world(DEV_A_ADDRESS),
    b: world(DEV_B_ADDRESS),
  };
}
type Pair = ReturnType<typeof twoWorlds>;

const create = (
  patch: Partial<Extract<ShareCommand, { field: "create" }>> = {},
): ShareCommand => ({
  id: "c-create",
  field: "create",
  connectionId: SHARED.id,
  ...SHARED_TARGET,
  person: DEV_B,
  scopes: ["ask"],
  network: "none",
  ...patch,
});
const revoke = (
  { a }: Pair,
  patch: Partial<Extract<ShareCommand, { field: "revoke" }>> = {},
): ShareCommand => ({
  id: "c-revoke",
  field: "revoke",
  uid: a.shares.list()[0]!.uid,
  revision: a.shares.list()[0]!.revision,
  container: "archive",
  confirmed: false,
  ...patch,
});

async function offered(pair = twoWorlds()) {
  const made = await pair.a.sharing.commands.submit(create());
  const invite = parseInvite(made.invite ?? "")!;
  const accept = (person = "dev-a@example.test") =>
    pair.b.sharing.commands.submit({
      id: "c-accept",
      field: "accept",
      invite,
      person,
      loginKey: null,
    });
  return { ...pair, made, invite, accept };
}
async function accepted() {
  const pair = await offered();
  // Dev B's World is running: from here it asks every minute.
  await pair.b.sharing.start();
  expect(await pair.accept()).toMatchObject({ state: "stored" });
  return pair;
}
/** One call made by Dev B's computer, whatever Dev B's World believes. */
const call = (
  pair: Awaited<ReturnType<typeof offered>>,
  name: string,
  body = {},
) =>
  pair.tailnet.at(DEV_B_ADDRESS).send({
    address: DEV_A_ADDRESS,
    port: pair.invite.port,
    path: `/peer/v1/${pair.invite.uid}/${name}`,
    body: JSON.stringify(body),
  });

test("a share is offered, accepted and published the same in both Worlds, each change recorded", async () => {
  const pair = await offered();
  const { a, b, tailnet, invite } = pair;
  expect(a.sharing.published()).toMatchObject([
    { role: "owner", grant: "offered", person: DEV_B, scopes: ["ask"] },
  ]);
  // The invitation again, while it is still an offer.
  expect(await a.sharing.invite(invite.uid)).toBe(pair.made.invite!);
  // An offer alone opens nothing.
  expect((await call(pair, "asks.list")).status).toBe(403);
  expect(await pair.accept()).toMatchObject({
    state: "stored",
    uid: invite.uid,
  });
  await expect(a.sharing.invite(invite.uid)).rejects.toThrow("no open");
  for (const [world, role, person] of [
    [a, "owner", DEV_B],
    [b, "recipient", "dev-a@example.test"],
  ] as const) {
    const [share] = world.sharing.published();
    expect(share).toMatchObject({
      uid: invite.uid,
      role,
      person,
      grant: "accepted",
      generation: 1,
      share_id: "demo",
    });
    // Nothing published names a computer, address or port.
    expect(JSON.stringify(share)).not.toMatch(/nDev|198\.51|4100/);
    expect(world.count.published).toBeGreaterThan(0);
  }
  expect(
    a.ledger.get().changes.map(({ actor, summary }) => [actor.label, summary]),
  ).toEqual([
    ["World", `Offered container demo with ${DEV_B} (ask; no network)`],
    [DEV_B, "Accepted container demo (ask) as Dev B"],
  ]);
  // Only the sharer listens.
  expect([...tailnet.listening.keys()]).toEqual([`${DEV_A_ADDRESS}:4100`]);
  expect(
    (
      await call(pair, "asks.answer", {
        id: "q-1",
        terms: pair.a.shares.list()[0]?.revision,
        answer: "main",
      })
    ).status,
  ).toBe(200);
  expect(pair.closed).toEqual([`q-1 by ${DEV_B}`]);
});

test("create is refused, and nothing stored, without a container, Tailscale or a free container", async () => {
  const { a, tailnet } = twoWorlds();
  const submit = a.sharing.commands.submit;
  expect(await submit(create({ connectionId: "studio" }))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("isn't a shared container"),
  });
  tailnet.down.add(DEV_A_ADDRESS);
  expect(await submit(create())).toMatchObject({
    state: "refused",
    detail: "Tailscale isn't running.",
  });
  expect(a.shares.list()).toEqual([]);
  expect(a.ledger.get().changes).toEqual([]);
  tailnet.down.clear();
  expect((await submit(create())).state).toBe("stored");
  expect(await submit(create({ person: "dev-c@example.test" }))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining(`already shared with ${DEV_B}`),
  });
});

test("while sharing is off no invitation is made or accepted, and nothing is stored or sent", async () => {
  const tailnet = fakeTailnet();
  const sharing = { on: false };
  const world = (address: string) => {
    const ledger = new WorldLedger("/synthetic/ledger.json", {
      persist: false,
    });
    return {
      ledger,
      ...shareWorld(tailnet, address, {
        ledger: () => ledger,
        publish: () => {},
        enabled: async () => sharing.on,
      }),
    };
  };
  const a = world(DEV_A_ADDRESS);
  const b = world(DEV_B_ADDRESS);
  expect(await a.sharing.commands.submit(create())).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Sharing is off"),
  });
  expect(tailnet.listening.size).toBe(0);
  sharing.on = true;
  const made = await a.sharing.commands.submit(create());
  expect(made.state).toBe("stored");
  sharing.on = false;
  expect(
    await b.sharing.commands.submit({
      id: "c-accept",
      field: "accept",
      invite: parseInvite(made.invite ?? "")!,
      person: "dev-a@example.test",
      loginKey: null,
    }),
  ).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Sharing is off"),
  });
  expect(b.shares.list()).toEqual([]);
  expect(tailnet.sent).toEqual([]);
  expect(a.ledger.get().changes).toHaveLength(1);
});

test("a command World can't record changes nothing", async () => {
  const { a, tailnet } = twoWorlds();
  a.ledger.close();
  await expect(a.sharing.commands.submit(create())).rejects.toThrow();
  expect(a.shares.list()).toEqual([]);
  await a.sharing.stop();
  expect(tailnet.listening.size).toBe(0);
});

test("accepting checks the person named, and only the invited person's World can", async () => {
  const pair = await offered();
  // Not the person Dev B was told: nothing is sent.
  expect(await pair.accept("dev-c@example.test")).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("doesn't belong to dev-c@example.test"),
  });
  expect(pair.tailnet.sent).toEqual([]);
  // Someone else who holds the invitation.
  pair.tailnet.nodes.set(DEV_B_ADDRESS, {
    login: "dev-c@example.test",
    node: "nDevC1",
  });
  expect((await pair.accept()).state).toBe("refused");
  expect(pair.b.shares.list()).toEqual([]);
  expect(pair.a.shares.list()[0]!.grant.state).toBe("offered");
});

test("scopes change from the value shown, at once here and within a minute there", async () => {
  const pair = await accepted();
  const { a, b, invite } = pair;
  const change = (revision: number): ShareCommand => ({
    id: "c-scopes",
    field: "scopes",
    uid: invite.uid,
    revision,
    scopes: ["join"],
  });
  expect(await a.sharing.commands.submit(change(1))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("changed since you looked"),
  });
  // The person it was shared with can't widen or change it.
  expect(await b.sharing.commands.submit(change(1))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Only dev-a@example.test"),
  });
  expect((await a.sharing.commands.submit(change(2))).state).toBe("stored");
  expect((await call(pair, "asks.list")).status).toBe(403);
  expect((await call(pair, "share.state")).status).toBe(200);
  await b.scheduler.fire();
  expect(b.sharing.published()[0]).toMatchObject({
    scopes: ["join"],
    state: "active",
  });
  await b.sharing.stop();
});

test("the network is offered as the container has it, carried in the invitation and published in both Worlds", async () => {
  const pair = twoWorlds();
  // The view showed no network, but the container has internet access.
  pair.a.container.network = "internet";
  expect(await pair.a.sharing.commands.submit(create())).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("internet access, not what was shown"),
  });
  expect(pair.a.shares.list()).toEqual([]);
  const made = await pair.a.sharing.commands.submit(
    create({ network: "internet" }),
  );
  const invite = parseInvite(made.invite ?? "")!;
  expect(invite.network).toBe("internet");
  expect(
    await pair.b.sharing.commands.submit({
      id: "c-accept",
      field: "accept",
      invite,
      person: "dev-a@example.test",
      loginKey: null,
    }),
  ).toMatchObject({ state: "stored" });
  for (const world of [pair.a, pair.b])
    expect(world.sharing.published()[0]?.network).toBe("internet");
});

test("a network change counts like a scope: from the value shown, recorded, the container stopped, and the other World follows", async () => {
  const pair = await accepted();
  const { a, b, invite } = pair;
  const change = (
    revision: number,
    network: "none" | "internet",
  ): ShareCommand => ({
    id: "c-network",
    field: "network",
    uid: invite.uid,
    revision,
    network,
  });
  expect(a.sharing.published()[0]?.network).toBe("none");
  expect(await a.sharing.commands.submit(change(1, "internet"))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("changed since you looked"),
  });
  expect(await b.sharing.commands.submit(change(1, "internet"))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Only dev-a@example.test"),
  });
  expect(await a.sharing.commands.submit(change(2, "none"))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("already has no network"),
  });
  a.engine.length = 0;
  expect(await a.sharing.commands.submit(change(2, "internet"))).toMatchObject({
    state: "stored",
    detail: expect.stringContaining("start it again"),
  });
  // A new start is needed: the container was stopped.
  expect(a.engine).toEqual([
    "world.containers.stop docker herdr-world-share-demo active",
  ]);
  expect(a.sharing.published()[0]?.network).toBe("internet");
  expect(a.ledger.get().changes.at(-1)).toMatchObject({
    command: "share.network",
    summary: expect.stringContaining("no network → internet access"),
  });
  await b.scheduler.fire();
  expect(b.sharing.published()[0]?.network).toBe("internet");
  expect(b.ledger.get().changes.at(-1)).toMatchObject({
    command: "share.network",
    actor: { label: "dev-a@example.test" },
  });
  await b.sharing.stop();
});

test("an invitation whose network changed before it was accepted is refused: the person accepts only what they saw", async () => {
  const pair = await offered();
  const { a, invite } = pair;
  expect(invite.network).toBe("none");
  const share = a.shares.list()[0]!;
  expect(
    await a.sharing.commands.submit({
      id: "c-network",
      field: "network",
      uid: share.uid,
      revision: share.revision,
      network: "internet",
    }),
  ).toMatchObject({ state: "stored" });
  expect(await pair.accept()).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("changed since your invitation"),
  });
  // The new invitation says so, and is accepted.
  const again = parseInvite(await a.sharing.invite(share.uid))!;
  expect(again.network).toBe("internet");
  expect(
    await pair.b.sharing.commands.submit({
      id: "c-accept-2",
      field: "accept",
      invite: again,
      person: "dev-a@example.test",
      loginKey: null,
    }),
  ).toMatchObject({ state: "stored" });
  // Neither World took the first one up.
  expect(pair.b.sharing.published()[0]?.network).toBe("internet");
  expect(a.shares.list()[0]?.grant.state).toBe("accepted");
});

test("revoke refuses the other World before the container is stopped, and both Worlds say revoked", async () => {
  const pair = await accepted();
  const { a, b, invite } = pair;
  const result = await a.sharing.commands.submit(revoke(pair));
  expect(result).toMatchObject({ state: "stored" });
  expect(result.detail).toContain("can't be recalled");
  // The share was already revoked when the engine was asked.
  expect(a.engine).toEqual([
    "world.containers.stop docker herdr-world-share-demo revoked",
  ]);
  expect(a.sharing.published()[0]).toMatchObject({
    state: "revoked",
    grant: "revoked",
    generation: 2,
  });
  // For a few minutes it still answers, only to say so.
  expect((await call(pair, "asks.list")).status).toBe(410);
  await b.scheduler.fire();
  expect(b.sharing.published()[0]).toMatchObject({
    state: "revoked",
    generation: 2,
  });
  expect(b.ledger.get().changes.at(-1)).toMatchObject({
    actor: { label: "dev-a@example.test" },
    summary: "Revoked container demo",
  });
  // Then nothing listens at all.
  await a.sharing.start();
  expect(pair.tailnet.listening.size).toBe(1);
  a.clock.now += 5 * 60_000;
  await a.scheduler.fire();
  expect(pair.tailnet.listening.size).toBe(0);
  expect(await a.sharing.commands.submit(revoke(pair))).toMatchObject({
    state: "refused",
    detail: "This share is already revoked.",
  });
  expect(a.shares.get(invite.uid)?.generation).toBe(2);
});

test("a World that can't be reached or verified changes nothing at the other", async () => {
  const pair = await accepted();
  const { a, b, tailnet } = pair;
  tailnet.down.add(DEV_B_ADDRESS);
  await b.scheduler.fire();
  tailnet.down.clear();
  await a.sharing.stop();
  await b.scheduler.fire();
  // Another person's computer now answers for that node.
  tailnet.nodes.set(DEV_A_ADDRESS, {
    login: "dev-c@example.test",
    node: "nDevA1",
  });
  await b.scheduler.fire();
  expect(b.sharing.published()[0]).toMatchObject({
    state: "active",
    revision: 1,
  });
});

test("removing the container needs a confirmation, and an engine that fails leaves it revoked", async () => {
  const pair = await accepted();
  const { a } = pair;
  expect(
    await a.sharing.commands.submit(revoke(pair, { container: "destroy" })),
  ).toMatchObject({ state: "refused" });
  expect(a.engine).toEqual([]);
  expect(a.sharing.published()[0]!.state).toBe("active");
  a.faults.engine = true;
  const result = await a.sharing.commands.submit(
    revoke(pair, { container: "destroy", confirmed: true }),
  );
  expect(result.state).toBe("stored");
  expect(result.detail).toContain("Docker couldn't stop the container");
  expect(result.detail).not.toContain("synthetic");
  expect(a.sharing.published()[0]!.state).toBe("revoked");
});

test("a revoked share never comes back: a new one has its own id and needs a new accept", async () => {
  const pair = await accepted();
  const { a, b } = pair;
  const old = pair.invite.uid;
  await a.sharing.commands.submit(revoke(pair));
  const again = await a.sharing.commands.submit(create());
  expect(again.state).toBe("stored");
  expect(again.uid).not.toBe(old);
  // The new share's live grant is not the old one's.
  expect((await call(pair, "asks.list")).status).toBe(410);
  pair.invite.uid = again.uid!;
  expect((await call(pair, "asks.list")).status).toBe(403);
  await b.sharing.stop();
});

test("share ids are random and well formed", () => {
  const ids = new Set(Array.from({ length: 200 }, newShareUid));
  expect(ids.size).toBe(200);
});

test("a question asked in the shared container records the instance running now", () => {
  const { a } = twoWorlds();
  expect(a.sharing.provenance(SHARED.id)).toEqual([
    containerInstanceKey({
      engine: "docker",
      shareId: "demo",
      id: SHARED_INSTANCE,
    }),
  ]);
  // Made again under the same name: another instance, another key.
  a.instance.id = "c-2";
  expect(a.sharing.provenance(SHARED.id)).toEqual([
    containerInstanceKey({ engine: "docker", shareId: "demo", id: "c-2" }),
  ]);
  // No container known, or another connection: nothing to show it by.
  a.instance.id = null;
  expect(a.sharing.provenance(SHARED.id)).toEqual([]);
  a.instance.id = SHARED_INSTANCE;
  expect(a.sharing.provenance("studio")).toEqual([]);
  expect(a.sharing.provenance(undefined)).toEqual([]);
});

test("an invitation goes only to the container World offered, as it runs and is connected now", async () => {
  const pair = twoWorlds();
  const { a } = pair;
  const nothing = () => {
    expect(a.shares.list()).toEqual([]);
    expect(a.ledger.get().changes.map(({ summary }) => summary)).not.toContain(
      `Offered container demo with ${DEV_B} (ask)`,
    );
  };
  // Stopped in another window before the dialog was sent.
  a.instance.id = null;
  expect(
    a.sharing.eligibility([{ connection_id: SHARED.id, generation: 1 }]),
  ).toEqual({ targets: [], why: "Start a shared container first." });
  expect(await a.sharing.commands.submit(create())).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("since you looked"),
  });
  nothing();
  // Made again under the same name: another container, another id.
  a.instance.id = "c-2";
  expect(await a.sharing.commands.submit(create())).toMatchObject({
    state: "refused",
  });
  // Reconnected: World publishes another generation.
  a.instance.id = SHARED_INSTANCE;
  a.sharing.eligibility([{ connection_id: SHARED.id, generation: 2 }]);
  expect(await a.sharing.commands.submit(create())).toMatchObject({
    state: "refused",
  });
  nothing();
  // Stopped while World was opening its listener: nothing is saved either.
  a.sharing.eligibility([{ connection_id: SHARED.id, generation: 1 }]);
  const sending = a.sharing.commands.submit(create());
  a.instance.id = null;
  const outcome = await sending;
  expect(outcome).toMatchObject({ state: "refused" });
  expect(outcome.invite).toBeUndefined();
  nothing();
  // The target World offers now is accepted.
  a.instance.id = SHARED_INSTANCE;
  expect(
    a.sharing.eligibility([{ connection_id: SHARED.id, generation: 1 }])
      .targets,
  ).toEqual([
    {
      connection_id: SHARED.id,
      generation: 1,
      container_id: SHARED_INSTANCE,
      label: "demo",
      network: "none",
    },
  ]);
  expect(await a.sharing.commands.submit(create())).toMatchObject({
    state: "stored",
  });
  // Shared now: no further target, and why.
  expect(
    a.sharing.eligibility([{ connection_id: SHARED.id, generation: 1 }]).why,
  ).toContain("already shared");
});
