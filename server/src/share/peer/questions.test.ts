import { expect, test } from "bun:test";
import { shareHostProfile } from "../../features/containers/share-host";
import { connectionRecoveryFingerprint } from "../../connections/profiles";
import type { LedgerAsk } from "../../world/world-ledger";
import { PeerRefusal } from "./handler";
import { sharedQuestions } from "./questions";
import { acceptedShare, DEV_B } from "./testing/shares";

const inContainer = connectionRecoveryFingerprint(
  shareHostProfile("docker", "demo", "shared-account"),
);
const otherContainer = connectionRecoveryFingerprint(
  shareHostProfile("podman", "demo", "shared-account"),
);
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
  const share = { ...acceptedShare(), revision: 1, createdAt: 0, updatedAt: 0 };
  return {
    closed,
    call: { person: DEV_B, current: () => share },
    shared: sharedQuestions({
      open: () => asks,
      containerKey: ({ engine, shareId }) =>
        connectionRecoveryFingerprint(
          shareHostProfile(engine, shareId, "shared-account"),
        ),
      close: async (id, close, person, recheck) => {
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
  await shared.answer(call, { id: "q-shared", answer: " Use main\r\nplease " });
  await shared.dismiss(call, { id: "q-shared" });
  expect(closed).toEqual([
    ["q-shared", { answer: "Use main\nplease" }, DEV_B.login],
    ["q-shared", "dismiss", DEV_B.login],
  ]);
  for (const id of ["q-kept", "q-other", "q-mine", "q-old", "q-none"]) {
    await expect(shared.answer(call, { id, answer: "x" })).rejects.toThrow(
      PeerRefusal,
    );
    await expect(shared.dismiss(call, { id })).rejects.toThrow(PeerRefusal);
  }
  expect(closed).toHaveLength(2);
});

test("an answer that could drive a terminal is refused", async () => {
  const { shared, call, closed } = questions(all);
  for (const answer of ["  ", "\u001b[201~rm", "a\u0000b", "a\rb", "a\u009bb"])
    await expect(
      shared.answer(call, { id: "q-shared", answer }),
    ).rejects.toThrow("not_plain_text");
  expect(closed).toEqual([]);
});
