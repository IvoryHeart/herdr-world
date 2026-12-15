import { expect, test } from "bun:test";
import {
  endpointFingerprint,
  parseInvite,
} from "../../../../shared/shareGrants";
import type { LedgerAsk } from "../../world/world-ledger";
import { WorldLedger } from "../../world/world-ledger";
import { inviteDigest } from "../peer/handler";
import { INVITE_LIFETIME_MS } from "../peer/protocol";
import { containerInstanceKey } from "../peer/questions";
import { LOGIN_KEY } from "../testing/keys";
import type { ShareCommand } from "./command";
import { newShareUid } from "./compose";
import {
  callAs,
  DEV_A_WORLD,
  DEV_B_WORLD,
  DEV_C_WORLD,
  endpointOf,
  fakeNetwork,
  SHARED,
  SHARED_INSTANCE,
  SHARED_TARGET,
  shareWorld,
} from "./testing/worlds";

const DEV_B = `Dev B (World ${endpointFingerprint(endpointOf(DEV_B_WORLD))})`;
const DEV_A_FP = endpointFingerprint(endpointOf(DEV_A_WORLD));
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
  const network = fakeNetwork();
  const closed: string[] = [];
  const world = (name: string) => {
    const ledger = new WorldLedger("/synthetic/ledger.json", {
      persist: false,
    });
    const count = { published: 0 };
    return {
      ledger,
      count,
      ...shareWorld(network, name, {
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
    network,
    closed,
    a: world(DEV_A_WORLD),
    b: world(DEV_B_WORLD),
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
/** The sharer's answer to whoever waits, from the revision it shows. */
const answer = (
  { a }: Pair,
  field: "allow" | "deny" | "invite_again",
): ShareCommand => ({
  id: `c-${field}`,
  field,
  uid: a.shares.list()[0]!.uid,
  revision: a.shares.list()[0]!.revision,
});

async function offered(pair = twoWorlds()) {
  const made = await pair.a.sharing.commands.submit(create());
  const invite = parseInvite(made.invite ?? "")!;
  const accept = (
    of: { sharing: Pair["b"]["sharing"] } = pair.b,
    link = invite,
  ) =>
    of.sharing.commands.submit({
      id: "c-accept",
      field: "accept",
      invite: link,
    });
  return { ...pair, made, invite, accept };
}
/** Dev B opened the link and waits; Dev B's World is running. */
async function joined() {
  const pair = await offered();
  await pair.b.sharing.start();
  expect(await pair.accept()).toMatchObject({ state: "stored" });
  return pair;
}
/** Dev A let Dev B in, and Dev B's World has heard so. */
async function accepted() {
  const pair = await joined();
  expect(
    await pair.a.sharing.commands.submit(answer(pair, "allow")),
  ).toMatchObject({
    state: "stored",
  });
  await pair.b.scheduler.fire();
  expect(pair.b.shares.list()[0]?.grant.state).toBe("accepted");
  return pair;
}
/** One call made with a World's own key, whatever its sharing believes. */
const call = (
  pair: Awaited<ReturnType<typeof offered>>,
  name: string,
  body: unknown = {},
  from = DEV_B_WORLD,
) =>
  callAs(
    pair.network,
    from,
    DEV_A_WORLD,
    `/peer/v1/${pair.invite.uid}/${name}`,
    body,
  );

test("a share is offered by a link, joined, allowed and published the same in both Worlds, each change recorded", async () => {
  const pair = await offered();
  const { a, b, network, invite } = pair;
  expect(pair.made.invite).toStartWith("web+herdrworld:join/hw2.");
  expect(invite.endpoint).toBe(a.endpoint);
  const [offer] = a.sharing.published();
  expect(offer).toMatchObject({
    role: "owner",
    grant: "offered",
    person: "invitation",
    scopes: ["ask"],
    invite_expires_at: INVITE_LIFETIME_MS,
  });
  // The link and its secret are never published, nor kept.
  const kept = JSON.stringify([a.sharing.published(), a.shares.list()]);
  expect(kept).not.toContain(invite.secret);
  expect(a.shares.list()[0]?.grant.invite?.hash).toBe(
    inviteDigest(invite.secret),
  );
  // An offer alone opens nothing.
  expect((await call(pair, "asks.list")).status).toBe(403);
  await b.sharing.start();
  expect(await pair.accept()).toMatchObject({
    state: "stored",
    uid: invite.uid,
  });
  // Dev B waits; Dev A's World shows who asks, and nothing is open yet.
  expect(b.sharing.published()[0]).toMatchObject({
    role: "recipient",
    grant: "offered",
    person: DEV_A_FP,
    member: { name: "Dev A" },
  });
  expect(a.sharing.published()[0]).toMatchObject({
    grant: "offered",
    pending: {
      member: { name: "Dev B" },
      endpoint: endpointFingerprint(b.endpoint),
      login_key: expect.stringContaining("SHA256:"),
    },
  });
  expect(a.sharing.published()[0]?.invite_expires_at).toBeUndefined();
  expect((await call(pair, "asks.list")).status).toBe(403);
  expect((await call(pair, "share.state")).status).toBe(200);
  expect(await a.sharing.commands.submit(answer(pair, "allow"))).toMatchObject({
    state: "stored",
  });
  await b.scheduler.fire();
  for (const [world, role, person] of [
    [a, "owner", endpointFingerprint(b.endpoint)],
    [b, "recipient", DEV_A_FP],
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
    expect(share?.pending).toBeUndefined();
    // Nothing published names a whole endpoint id or the secret.
    expect(JSON.stringify(share)).not.toContain(a.endpoint);
    expect(JSON.stringify(share)).not.toContain(b.endpoint);
    expect(world.count.published).toBeGreaterThan(0);
  }
  expect(a.shares.list()[0]?.grant).toMatchObject({
    person: b.endpoint,
    node: b.endpoint,
    loginKey: LOGIN_KEY,
    invite: null,
    pending: null,
  });
  expect(a.ledger.get().changes.map(({ command }) => command)).toEqual([
    "share.create",
    "share.join",
    "share.allow",
  ]);
  expect(a.ledger.get().changes.at(-1)?.summary).toStartWith(
    `Let ${DEV_B} into container demo (ask)`,
  );
  // Only the sharer listens.
  expect([
    network.listening(DEV_A_WORLD),
    network.listening(DEV_B_WORLD),
  ]).toEqual([true, false]);
  expect(
    (
      await call(pair, "asks.answer", {
        id: "q-1",
        terms: pair.a.shares.list()[0]?.revision,
        answer: "main",
      })
    ).status,
  ).toBe(200);
  expect(pair.closed).toEqual([`q-1 by ${b.endpoint}`]);
  // Another World with the same calls gets nothing.
  expect((await call(pair, "asks.list", {}, DEV_C_WORLD)).status).toBe(403);
  await b.sharing.stop();
});

test("an invitation is used once: a second World, a wrong secret or an old link opens nothing", async () => {
  const pair = await offered();
  const { a, invite } = pair;
  const c = shareWorld(pair.network, DEV_C_WORLD, {
    ledger: () => new WorldLedger("/synthetic/c.json", { persist: false }),
    publish: () => {},
  });
  // A wrong secret is refused like anything else, and uses nothing up.
  const wrong = { ...invite, secret: "a".repeat(52) };
  expect(await pair.accept(c, wrong)).toMatchObject({ state: "refused" });
  expect(a.shares.list()[0]?.grant.pending).toBeNull();
  expect(await pair.accept()).toMatchObject({ state: "stored" });
  // The link is spent: the next World is told so.
  expect(await pair.accept(c)).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("new one"),
  });
  expect(c.shares.list()).toEqual([]);
  expect(a.shares.list()[0]?.grant.pending?.endpoint).toBe(pair.b.endpoint);
  // A new link replaces the old, and lets nobody in by itself.
  const again = await a.sharing.commands.submit(answer(pair, "invite_again"));
  expect(again).toMatchObject({ state: "stored" });
  expect(again.invite).not.toBe(pair.made.invite);
  expect(a.shares.list()[0]?.grant.pending).toBeNull();
  expect(await pair.accept(c, invite)).toMatchObject({ state: "refused" });
  // A day later the new one has run out too.
  a.clock.now += INVITE_LIFETIME_MS;
  expect(await pair.accept(c, parseInvite(again.invite ?? "")!)).toMatchObject({
    state: "refused",
  });
});

test("deny ends the invitation, and the World that waited is told and lets go", async () => {
  const pair = await joined();
  const { a, b } = pair;
  expect(await a.sharing.commands.submit(answer(pair, "deny"))).toMatchObject({
    state: "stored",
  });
  expect(a.sharing.published()[0]).toMatchObject({ grant: "offered" });
  expect(a.sharing.published()[0]?.pending).toBeUndefined();
  expect(a.sharing.published()[0]?.invite_expires_at).toBeUndefined();
  expect(await a.sharing.commands.submit(answer(pair, "allow"))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Nobody is waiting"),
  });
  expect((await call(pair, "share.state")).status).toBe(410);
  await b.scheduler.fire();
  expect(b.sharing.published()[0]).toMatchObject({ state: "revoked" });
  expect(a.ledger.get().changes.at(-1)?.command).toBe("share.deny");
  await b.sharing.stop();
});

test("a World waiting to be let in runs out after a day", async () => {
  const pair = await joined();
  const { a } = pair;
  a.clock.now += INVITE_LIFETIME_MS;
  expect(a.sharing.published()[0]?.pending).toBeUndefined();
  expect(await a.sharing.commands.submit(answer(pair, "allow"))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("ran out"),
  });
  expect((await call(pair, "share.state")).status).toBe(410);
  await pair.b.sharing.stop();
});

test("create is refused, and nothing stored, without a container, a direct connection or a free container", async () => {
  const { a } = twoWorlds();
  const submit = a.sharing.commands.submit;
  expect(await submit(create({ connectionId: "studio" }))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("isn't a shared container"),
  });
  a.failing.net = "Direct connections aren't available on this computer.";
  expect(await submit(create())).toMatchObject({
    state: "refused",
    detail: "Direct connections aren't available on this computer.",
  });
  expect(a.shares.list()).toEqual([]);
  expect(a.ledger.get().changes).toEqual([]);
  a.failing.net = null;
  expect((await submit(create())).state).toBe("stored");
  expect(await submit(create())).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("already shared with the person invited"),
  });
});

test("while sharing is off no invitation is made, joined or allowed, and nothing is stored or sent", async () => {
  const network = fakeNetwork();
  const sharing = { on: false };
  const world = (name: string) => {
    const ledger = new WorldLedger("/synthetic/ledger.json", {
      persist: false,
    });
    return {
      ledger,
      ...shareWorld(network, name, {
        ledger: () => ledger,
        publish: () => {},
        enabled: async () => sharing.on,
      }),
    };
  };
  const a = world(DEV_A_WORLD);
  const b = world(DEV_B_WORLD);
  expect(await a.sharing.commands.submit(create())).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Sharing is off"),
  });
  expect(network.bound(DEV_A_WORLD)).toBe(false);
  sharing.on = true;
  const made = await a.sharing.commands.submit(create());
  expect(made.state).toBe("stored");
  sharing.on = false;
  expect(
    await b.sharing.commands.submit({
      id: "c-accept",
      field: "accept",
      invite: parseInvite(made.invite ?? "")!,
    }),
  ).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("Sharing is off"),
  });
  expect(b.shares.list()).toEqual([]);
  expect(network.sent).toEqual([]);
  expect(a.ledger.get().changes).toHaveLength(1);
});

test("a command World can't record changes nothing", async () => {
  const { a, network } = twoWorlds();
  a.ledger.close();
  await expect(a.sharing.commands.submit(create())).rejects.toThrow();
  expect(a.shares.list()).toEqual([]);
  await a.sharing.stop();
  expect(network.bound(DEV_A_WORLD)).toBe(false);
});

test("a World never joins its own invitation", async () => {
  const pair = await offered();
  expect(await pair.accept(pair.a)).toMatchObject({ state: "refused" });
  expect(pair.a.shares.list()[0]?.grant.pending).toBeNull();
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
    detail: expect.stringContaining("Only Dev A"),
  });
  expect((await a.sharing.commands.submit(change(3))).state).toBe("stored");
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
    detail: expect.stringContaining("Only Dev A"),
  });
  expect(await a.sharing.commands.submit(change(3, "none"))).toMatchObject({
    state: "refused",
    detail: expect.stringContaining("already has no network"),
  });
  a.engine.length = 0;
  expect(await a.sharing.commands.submit(change(3, "internet"))).toMatchObject({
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
    actor: { label: `Dev A (World ${DEV_A_FP})` },
  });
  await b.sharing.stop();
});

test("an invitation whose network changed before it was opened is refused: the person joins only what they saw", async () => {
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
  // The refused join used nothing up; a new link says the new network.
  const made = await a.sharing.commands.submit(answer(pair, "invite_again"));
  const again = parseInvite(made.invite ?? "")!;
  expect(again.network).toBe("internet");
  expect(await pair.accept(pair.b, again)).toMatchObject({ state: "stored" });
  expect(pair.b.sharing.published()[0]?.network).toBe("internet");
  expect(a.shares.list()[0]?.grant.pending?.endpoint).toBe(pair.b.endpoint);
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
    actor: { label: `Dev A (World ${DEV_A_FP})` },
    summary: "Revoked container demo",
  });
  // Then nothing listens at all.
  await a.sharing.start();
  expect(pair.network.listening(DEV_A_WORLD)).toBe(true);
  a.clock.now += 5 * 60_000;
  await a.scheduler.fire();
  expect(pair.network.bound(DEV_A_WORLD)).toBe(false);
  expect(await a.sharing.commands.submit(revoke(pair))).toMatchObject({
    state: "refused",
    detail: "This share is already revoked.",
  });
  expect(a.shares.get(invite.uid)?.generation).toBe(2);
});

test("a World that can't be reached changes nothing at the other", async () => {
  const pair = await accepted();
  const { a, b, network } = pair;
  const before = b.shares.list()[0]?.revision;
  network.down.add(DEV_B_WORLD);
  await b.scheduler.fire();
  network.down.clear();
  await a.sharing.stop();
  await b.scheduler.fire();
  expect(b.sharing.published()[0]).toMatchObject({
    state: "active",
    revision: before,
    problem: "Their World couldn't be reached.",
  });
  await b.sharing.stop();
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
  // The new share's grant is not the old one's.
  expect((await call(pair, "asks.list")).status).toBe(410);
  pair.invite.uid = again.uid!;
  expect((await call(pair, "asks.list")).status).toBe(403);
  expect(a.shares.get(again.uid!)?.grant.node).toBeNull();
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
      "Offered container demo (ask; no network)",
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
