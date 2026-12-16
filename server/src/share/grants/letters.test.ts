/** Dev A's questions in Dev B's Post office, over the in-memory direct network. */
import { afterEach, describe, expect, test } from "bun:test";
import type { ShareScope } from "../../../../shared/shareGrants";
import { parseInvite } from "../../../../shared/shareGrants";
import { admitVerb } from "../../verbs/admission";
import { registeredVerb } from "../../verbs/registry";
import { createWorldCliService } from "../../world/world-cli-service";
import { type LedgerAsk, WorldLedger } from "../../world/world-ledger";
import { containerInstanceKey } from "../peer/questions";
import { LETTER_LIMITS } from "./letters";
import {
  DEV_A_WORLD,
  DEV_B_WORLD,
  endpointOf,
  fakeNetwork,
  SHARED,
  SHARED_INSTANCE,
  SHARED_TARGET,
  shareWorld,
} from "./testing/worlds";

/** Who Dev A's World says closed a question: the endpoint that called. */
const DEV_B = endpointOf(DEV_B_WORLD);
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

const ask = (patch: Partial<LedgerAsk> = {}): LedgerAsk => ({
  id: "q-1",
  at: 1,
  actor: { label: "Builder", verified: true },
  question: "Which branch?",
  options: ["main", "next"],
  owner_only: false,
  runtimes: [
    containerInstanceKey({
      engine: "docker",
      shareId: SHARED.share_id,
      id: SHARED_INSTANCE,
    }),
  ],
  ...patch,
});

/** Dev A's World with these questions, shared with Dev B's, which reads them. */
async function letters(asks: LedgerAsk[], scopes: ShareScope[] = ["ask"]) {
  const network = fakeNetwork();
  const closed: string[] = [];
  const ledger = () =>
    new WorldLedger("/synthetic/ledger.json", { persist: false });
  const [ledgerA, ledgerB] = [ledger(), ledger()];
  const a = shareWorld(network, DEV_A_WORLD, {
    ledger: () => ledgerA,
    publish: () => {},
    questions: {
      open: () => asks,
      close: async (id, close, person, recheck) => {
        recheck();
        closed.push(`${id} ${JSON.stringify(close)} by ${person}`);
        asks.splice(
          asks.findIndex((each) => each.id === id),
          1,
        );
      },
    },
  });
  const b = shareWorld(network, DEV_B_WORLD, {
    ledger: () => ledgerB,
    publish: () => {},
  });
  stops.push(a.sharing.stop, b.sharing.stop);
  const made = await a.sharing.commands.submit({
    id: "c-create",
    field: "create",
    connectionId: SHARED.id,
    ...SHARED_TARGET,
    scopes,
    network: "none",
  });
  const invite = parseInvite(made.invite ?? "");
  if (!invite) throw new Error("no invitation");
  await b.sharing.commands.submit({ id: "c-accept", field: "accept", invite });
  await a.sharing.commands.submit({
    id: "c-allow",
    field: "allow",
    uid: invite.uid,
    revision: a.shares.get(invite.uid)?.revision ?? 0,
  });
  // Dev B's World learns at its first look that it was let in, and reads
  // the letters at the next.
  await b.sharing.start();
  if (b.shares.get(invite.uid)?.grant.state !== "accepted")
    throw new Error("not let in");
  await b.scheduler.fire(LETTER_LIMITS.pollMs);
  // Dev B's own World, as its Post office asks it.
  const office = createWorldCliService({
    board: () => {
      throw new Error("no board here");
    },
    ledger: () => ledgerB,
    now: () => b.clock.now,
    townMoveQueues: new Map(),
    publishBoard: () => {},
    broadcast: () => {},
    snapshots: () => null,
    connections: () => ({
      list: () => [],
      defaultId: () => null,
      readyRuntimeLease: () => null,
    }),
  });
  office.showOutsideAsks(b.sharing.letters);
  const { uid } = invite;
  /** A question's id in Dev B's World, under the share as both have it now. */
  const idOf = (ask: string) =>
    `share~${uid}~${b.shares.get(uid)?.revision}~${a.shares.get(uid)?.revision}~${ask}`;
  return { a, b, network, closed, office, uid, idOf };
}

describe("a letter in Dev B's Post office", () => {
  test("shows Dev A's question as theirs, outside and untrusted, and one answer closes it there", async () => {
    const { b, closed, office, idOf } = await letters([ask()]);
    const id = idOf("q-1");
    expect(await office.rpc("world.asks.get", {})).toMatchObject({
      asks: [
        {
          id,
          question: "Which branch?",
          options: ["main", "next"],
          actor: { label: "Builder", verified: false },
          home: { name: "Dev A's World (outside, untrusted)", url: null },
        },
      ],
    });
    expect(b.letters.changed).toBe(1);
    admitVerb(
      registeredVerb("rpc", "world.ask.answer"),
      { id, answer: "main" },
      {
        actor: "browser",
        authorized: () => true,
        capabilities: () => new Set(["world"]),
        preconditions: () => true,
      },
    );
    expect(
      await office.rpc("world.ask.answer", { id, answer: "main" }),
    ).toMatchObject({ asks: [] });
    expect(closed).toEqual([`q-1 {"answer":"main"} by ${DEV_B}`]);
    // Nothing of it is kept, or delivered to anything, in Dev B's World.
    expect(b.sharing.letters.list()).toEqual([]);
  });

  test("is dismissed one at a time, and a closed one says so", async () => {
    const { closed, office, idOf } = await letters([ask(), ask({ id: "q-2" })]);
    const id = idOf("q-2");
    await expect(
      office.rpc("world.ask.dismiss", { id, all_from_asker: true }),
    ).rejects.toThrow("one at a time");
    await office.rpc("world.ask.dismiss", { id });
    expect(closed).toEqual([`q-2 "dismiss" by ${DEV_B}`]);
    await expect(
      office.rpc("world.ask.answer", { id, answer: "Yes" }),
    ).rejects.toThrow("already closed");
  });

  test("an answer that could act in a terminal is not sent", async () => {
    const { closed, office, idOf, network } = await letters([ask()]);
    const before = network.sent.length;
    await expect(
      office.rpc("world.ask.answer", {
        id: idOf("q-1"),
        answer: "yes\u001b[A",
      }),
    ).rejects.toThrow("plain text");
    expect([closed, network.sent.length]).toEqual([[], before]);
  });
});

describe("a question whose share changed since it was shown", () => {
  const change = (
    { a, uid }: Awaited<ReturnType<typeof letters>>,
    scopes: ShareScope[],
  ) =>
    a.sharing.commands.submit({
      id: "c-scopes",
      field: "scopes",
      uid,
      revision: a.shares.get(uid)?.revision ?? 0,
      scopes,
    });

  test("is not answered from the old view, and is listed again under the new grant", async () => {
    const made = await letters([ask()]);
    const { b, closed, idOf } = made;
    const old = idOf("q-1");
    await change(made, ["ask", "join"]);
    await b.scheduler.fire();
    expect(idOf("q-1")).not.toBe(old);
    for (const stale of [
      () => b.sharing.letters.answer(old, "main"),
      () => b.sharing.letters.dismiss(old),
    ])
      await expect(stale()).rejects.toThrow("changed since the question");
    expect(closed).toEqual([]);
    await b.scheduler.fire();
    expect(b.sharing.letters.list().map(({ id }) => id)).toEqual([idOf("q-1")]);
    await b.sharing.letters.answer(idOf("q-1"), "main");
    expect(closed).toEqual([`q-1 {"answer":"main"} by ${DEV_B}`]);
  });

  test("an answer that was on its way when the share changed is dropped", async () => {
    const { b, uid } = await letters([ask()]);
    const share = b.shares.get(uid);
    if (!share) throw new Error("no share");
    const reading = b.scheduler.fire();
    // Stored while Dev A's World still answers under the revision before.
    const { role, state, engine, shareId, access, generation } = share;
    const { network } = share;
    await b.shares.put(share.revision, {
      ...{
        uid,
        role,
        state,
        engine,
        shareId,
        access,
        network,
        generation,
      },
      grant: { ...share.grant, scopes: ["ask", "join"] },
    });
    expect(b.sharing.letters.list()).toEqual([]);
    await reading;
    const now = b.shares.get(uid)?.revision;
    for (const { id } of b.sharing.letters.list())
      expect(id).toContain(`~${now}~`);
  });
});

describe("Reception's actions and late replies", () => {
  test("an answer or dismissal from before the sharer's change leaves the question open there", async () => {
    const made = await letters([ask()]);
    const { a, b, office, closed, uid, idOf } = made;
    const shown = idOf("q-1");
    // Dev A changes another scope and keeps ask; Dev B's World hasn't looked since.
    await a.sharing.commands.submit({
      id: "c-scopes",
      field: "scopes",
      uid,
      revision: a.shares.get(uid)?.revision ?? 0,
      scopes: ["ask", "join"],
    });
    await expect(
      office.rpc("world.ask.answer", { id: shown, answer: "main" }),
    ).rejects.toThrow("changed since this question was shown");
    await expect(
      office.rpc("world.ask.dismiss", { id: shown }),
    ).rejects.toThrow("changed since this question was shown");
    expect(closed).toEqual([]);
    // The fresh reference, read after the change, closes it.
    await b.scheduler.fire();
    await b.scheduler.fire();
    const fresh = idOf("q-1");
    expect(fresh).not.toBe(shown);
    expect(b.sharing.letters.list().map(({ id }) => id)).toEqual([fresh]);
    await office.rpc("world.ask.answer", { id: fresh, answer: "main" });
    expect(closed).toEqual([`q-1 {"answer":"main"} by ${DEV_B}`]);
  });

  test("a list that was read before a newer one never replaces it", async () => {
    const made = await letters([ask(), ask({ id: "q-2" })]);
    const { a, b, network, uid, idOf } = made;
    const release = network.hold("asks.list");
    // The older read: Dev A's World answers it now, the reply comes late.
    const older = b.scheduler.fire(LETTER_LIMITS.pollMs);
    const before = a.shares.get(uid)?.revision;
    await a.sharing.commands.submit({
      id: "c-scopes",
      field: "scopes",
      uid,
      revision: a.shares.get(uid)?.revision ?? 0,
      scopes: ["ask", "join"],
    });
    // A newer read under the new terms, after a refused dismissal from the old view.
    const stale = `share~${uid}~${b.shares.get(uid)?.revision}~${before}~q-2`;
    await expect(b.sharing.letters.dismiss(stale)).rejects.toThrow(
      "changed since this question was shown",
    );
    const newer = b.sharing.letters.list().map(({ id }) => id);
    expect(newer).toEqual([idOf("q-1"), idOf("q-2")]);
    release();
    await older;
    expect(b.sharing.letters.list().map(({ id }) => id)).toEqual(newer);
  });

  test("sixty long multilingual questions all arrive, in replies within the limit", async () => {
    const asks = Array.from({ length: 60 }, (_, n) =>
      ask({
        id: `q-${n}`,
        at: n,
        question: "質問".repeat(2_000),
        options: Array.from({ length: 12 }, () => "選択".repeat(200)),
      }),
    );
    const { b, network } = await letters(asks);
    const listed = b.sharing.letters.list();
    expect(listed.map(({ id }) => id.split("~").at(-1))).toEqual(
      asks.map(({ id }) => id),
    );
    expect(listed[0]?.question).toBe("質問".repeat(2_000));
    const pages = network.sent.filter(({ path }) => path.endsWith("asks.list"));
    expect(pages.length).toBeGreaterThan(1);
  });
});

describe("what never shows", () => {
  test("a question kept for Dev A, or asked elsewhere, or without the scope ask", async () => {
    const kept = await letters([
      ask({ owner_only: true }),
      ask({ id: "q-2", runtimes: ["0".repeat(64)] }),
    ]);
    expect(kept.b.sharing.letters.list()).toEqual([]);
    const { b, network, idOf } = await letters([ask()], ["join"]);
    expect(b.sharing.letters.list()).toEqual([]);
    expect(network.sent.map(({ path }) => path).join()).not.toContain("asks.");
    await expect(b.sharing.letters.answer(idOf("q-1"), "Yes")).rejects.toThrow(
      "no longer lets you answer",
    );
    await expect(
      b.sharing.letters.answer("share~s-1~1~../x", "Yes"),
    ).rejects.toThrow("no longer lets you answer");
  });

  test("text that acts instead of being read, or more than World lists", async () => {
    const asks = Array.from({ length: 80 }, (_, n) =>
      ask({
        id: `q-${n}`,
        question: `Look ![x](https://example.test/p.png) <img src=x>\u001b]0;‮${"y".repeat(9_000)}`,
        options: Array.from({ length: 40 }, () => "a\nb".repeat(400)),
        actor: { label: "Builder\nDev B", verified: true },
      }),
    );
    asks.unshift(ask({ id: "../up" }), ask({ id: "q-x", question: " " }));
    // Dev A's World bounds its own answer; a changed program would not.
    const { b } = await letters(asks);
    const listed = b.sharing.letters.list();
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.length).toBeLessThanOrEqual(60);
    for (const { id, question, options, actor } of listed) {
      expect(id).toMatch(/~q-\d+$/);
      expect(question).not.toMatch(/!\[|<img|[\u001b‮]/);
      expect(question.length).toBeLessThanOrEqual(LETTER_LIMITS.question);
      expect(options.length).toBeLessThanOrEqual(LETTER_LIMITS.options);
      expect(options.join()).not.toContain("\n");
      expect(actor).toEqual({ label: "Builder Dev B", verified: false });
    }
  });

  test("questions stay a minute while Dev A's World doesn't answer, and go at once with the share", async () => {
    const { a, b, network, uid } = await letters([ask()]);
    network.down.add(DEV_B_WORLD);
    b.clock.now += LETTER_LIMITS.pollMs;
    await b.scheduler.fire();
    expect(b.sharing.letters.list()).toHaveLength(1);
    b.clock.now += LETTER_LIMITS.keptMs;
    await b.scheduler.fire();
    expect(b.sharing.letters.list()).toEqual([]);
    network.down.clear();
    await b.scheduler.fire();
    expect(b.sharing.letters.list()).toHaveLength(1);
    await a.sharing.commands.submit({
      id: "c-revoke",
      field: "revoke",
      uid,
      revision: a.shares.get(uid)?.revision ?? 0,
      container: "archive",
      confirmed: false,
    });
    await b.scheduler.fire();
    expect(b.sharing.letters.list()).toEqual([]);
  });
});
