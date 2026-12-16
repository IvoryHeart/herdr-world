import { expect, test } from "bun:test";
import type { ShareRecord } from "../../storage/share-store";
import type { LedgerAsk } from "../../world/world-ledger";
import { PeerRefusal } from "./handler";
import { PEER_LIMITS } from "./protocol";
import { containerInstanceKey, sharedQuestions } from "./questions";
import { acceptedShare, DEV_B, DEV_C } from "./testing/shares";

const instance = (engine: "docker" | "podman", id: string) =>
  containerInstanceKey({ engine, shareId: "demo", id });
const inContainer = instance("docker", "c-1");
const otherContainer = instance("podman", "c-1");
const ask = (id: string, patch: Partial<LedgerAsk> = {}): LedgerAsk => ({
  id,
  at: 1,
  actor: {
    label: "Builder",
    verified: true,
    connection_id: "share-docker-demo",
    pane_id: "t1",
  },
  question: "Which branch?",
  options: ["main"],
  owner_only: false,
  runtimes: [inContainer, "f".repeat(64)],
  ...patch,
});

function questions(asks: LedgerAsk[]) {
  const closed: unknown[][] = [];
  let share: ShareRecord = {
    ...acceptedShare(),
    revision: 1,
    createdAt: 0,
    updatedAt: 0,
  };
  /** The engine's id of the container running now, or null. */
  const box = { id: "c-1" as string | null };
  /** Runs between admission and the ledger write. */
  const between = { run: () => {} };
  return {
    closed,
    box,
    between,
    /** The sharer changes the share: its revision rises. */
    change: (patch: Partial<ShareRecord> = {}) => {
      share = { ...share, ...patch, revision: share.revision + 1 };
    },
    call: { caller: { endpoint: DEV_B }, current: () => share },
    shared: sharedQuestions({
      open: () => asks,
      instanceKey: ({ engine, shareId }) =>
        box.id ? containerInstanceKey({ engine, shareId, id: box.id }) : null,
      close: async (id, close, person, recheck) => {
        recheck();
        between.run();
        recheck();
        closed.push([id, close, person]);
      },
    }),
  };
}

const all = [
  ask("q-shared"),
  ask("q-kept", { owner_only: true }),
  ask("q-other", { runtimes: [otherContainer] }),
  ask("q-mine", { runtimes: ["f".repeat(64)] }),
  ask("q-old", { runtimes: undefined }),
];

test("only questions asked in the shared container are shown, with no place or connection", async () => {
  const { shared, call } = questions(all);
  expect(await shared.list(call)).toEqual({
    terms: 1,
    asks: [
      {
        id: "q-shared",
        at: 1,
        actor: { label: "Builder", verified: true },
        question: "Which branch?",
        options: ["main"],
        owner_only: false,
      },
    ],
  });
});

test("an answer or dismissal is the person's own, for a shown question only", async () => {
  const { shared, call, closed } = questions(all);
  await shared.answer(call, {
    id: "q-shared",
    terms: 1,
    answer: " Use main\r\nplease ",
  });
  await shared.dismiss(call, { id: "q-shared", terms: 1 });
  expect(closed).toEqual([
    ["q-shared", { answer: "Use main\nplease" }, DEV_B],
    ["q-shared", "dismiss", DEV_B],
  ]);
  for (const id of ["q-kept", "q-other", "q-mine", "q-old", "q-none"]) {
    await expect(
      shared.answer(call, { id, terms: 1, answer: "x" }),
    ).rejects.toThrow(PeerRefusal);
    await expect(shared.dismiss(call, { id, terms: 1 })).rejects.toThrow(
      PeerRefusal,
    );
  }
  expect(closed).toHaveLength(2);
});

test("an answer that could drive a terminal is refused", async () => {
  const { shared, call, closed } = questions(all);
  for (const answer of ["  ", "\u001b[201~rm", "a\u0000b", "a\rb", "a\u009bb"])
    await expect(
      shared.answer(call, { id: "q-shared", terms: 1, answer }),
    ).rejects.toThrow("not_plain_text");
  expect(closed).toEqual([]);
});

test("a question stays with the container instance it was asked in", async () => {
  const { shared, call, closed, box, change } = questions([ask("q-shared")]);
  // The container and its workspace are retired; a new one under the same
  // name is shared with someone who may only answer questions.
  box.id = "c-2";
  change({ grant: { ...acceptedShare().grant, person: DEV_C, node: DEV_C } });
  expect((await shared.list(call)).asks).toEqual([]);
  await expect(
    shared.answer(call, { id: "q-shared", terms: 2, answer: "x" }),
  ).rejects.toThrow("question_closed");
  await expect(
    shared.dismiss(call, { id: "q-shared", terms: 2 }),
  ).rejects.toThrow("question_closed");
  // No container World knows of: nothing is shown either.
  box.id = null;
  expect((await shared.list(call)).asks).toEqual([]);
  expect(closed).toEqual([]);
  // The original container connects again: its question is the grant's again.
  box.id = "c-1";
  expect((await shared.list(call)).asks.map(({ id }) => id)).toEqual([
    "q-shared",
  ]);
  await shared.dismiss(call, { id: "q-shared", terms: 2 });
  expect(closed).toHaveLength(1);
});

test("a close names the terms it was listed under, and they hold up to the write", async () => {
  const { shared, call, closed, change, between } = questions([
    ask("q-shared"),
  ]);
  const listed = await shared.list(call);
  expect(listed.terms).toBe(1);
  // Another scope changes while ask stays.
  change({ grant: { ...acceptedShare().grant, scopes: ["ask", "join"] } });
  await expect(
    shared.answer(call, { id: "q-shared", terms: listed.terms, answer: "x" }),
  ).rejects.toThrow("terms_changed");
  await expect(
    shared.dismiss(call, { id: "q-shared", terms: listed.terms }),
  ).rejects.toThrow("terms_changed");
  expect(closed).toEqual([]);
  // Listed again: the fresh terms close it.
  const fresh = await shared.list(call);
  expect(fresh.terms).toBe(2);
  // The share changes between admission and the ledger write: nothing is written.
  between.run = () => change();
  await expect(
    shared.answer(call, { id: "q-shared", terms: fresh.terms, answer: "x" }),
  ).rejects.toThrow("terms_changed");
  expect(closed).toEqual([]);
  between.run = () => {};
  const again = await shared.list(call);
  await shared.answer(call, {
    id: "q-shared",
    terms: again.terms,
    answer: "x",
  });
  expect(closed).toEqual([["q-shared", { answer: "x" }, DEV_B]]);
});

test("the list comes in pages that each fit the reply limit, and every question is reached", async () => {
  // Sixty legal questions of multibyte text, each with twelve long options.
  const asks = Array.from({ length: 60 }, (_, n) =>
    ask(`q-${String(n).padStart(2, "0")}`, {
      at: n,
      question: "語".repeat(4_000),
      options: Array.from({ length: 12 }, () => "選".repeat(400)),
      actor: { label: "構築".repeat(40), verified: true },
    }),
  );
  const { shared, call } = questions(asks);
  const seen: string[] = [];
  let after: string | undefined;
  for (let page = 0; page < 60; page++) {
    const reply = await shared.list(call, after ? { after } : {});
    const size = new TextEncoder().encode(
      JSON.stringify({ ok: true, result: reply }),
    ).length;
    expect(size).toBeLessThanOrEqual(PEER_LIMITS.replyBytes);
    expect(reply.asks.length).toBeGreaterThan(0);
    seen.push(...reply.asks.map(({ id }) => id));
    if (!("next" in reply)) break;
    after = reply.next;
  }
  expect(seen).toEqual(asks.map(({ id }) => id));
});
