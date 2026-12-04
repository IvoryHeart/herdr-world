import { expect, test } from "bun:test";
import {
  admitConversation,
  SESSION_LOST_DETAIL,
  SESSION_RECHECK_DELAYS_MS,
  type SessionWitness,
  type ShownBinding,
} from "./sessionRecheck";
import type { Conversation } from "./types";

const INSTALL = "herdr-world integration install claude";

function conversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    conversation_version: 1,
    pane_id: "p1",
    agent: "claude",
    agent_status: "working",
    session_binding: "reported",
    session_fingerprint: "fp-1",
    session_label: null,
    status: "ok",
    unavailable: null,
    latest: null,
    ...overrides,
  };
}

const noSession = conversation({
  session_binding: null,
  session_fingerprint: null,
  status: "unavailable",
  unavailable: {
    reason: "no_session",
    detail: "Herdr does not report this agent's session.",
    command: INSTALL,
  },
});

const BOUND: ShownBinding = {
  connectionId: "conn-a",
  runtimeGeneration: 7,
  paneId: "p1",
  agent: "claude",
};

const witness = (
  shown: ShownBinding | null,
  extra: Partial<SessionWitness> = {},
): SessionWitness => ({
  connectionId: "conn-a",
  runtimeGeneration: 7,
  paneId: "p1",
  shown,
  ...extra,
});

test("a bound pane answering no_session once is re-checked, keeping what is shown", () => {
  expect(admitConversation(noSession, witness(BOUND), 0)).toEqual({
    kind: "recheck",
    delayMs: SESSION_RECHECK_DELAYS_MS[0],
  });
  // The re-check finds the session again: it is shown.
  const found = conversation();
  expect(admitConversation(found, witness(BOUND), 1)).toEqual({
    kind: "show",
    conversation: found,
  });
});

test("a pane never bound still shows the install advice", () => {
  expect(admitConversation(noSession, witness(null), 0)).toEqual({
    kind: "show",
    conversation: noSession,
  });
});

test("World's published leaf fingerprint counts as seen bound", () => {
  expect(
    admitConversation(noSession, witness(null, { leafFingerprint: "fp-1" }), 0)
      .kind,
  ).toBe("recheck");
});

test("a new occupant of a reused pane ID is not the bound one shown", () => {
  // The runtime restarted and reused the pane ID.
  expect(
    admitConversation(noSession, witness(BOUND, { runtimeGeneration: 8 }), 0),
  ).toEqual({ kind: "show", conversation: noSession });
  // Another connection's pane with the same ID.
  expect(
    admitConversation(noSession, witness(BOUND, { connectionId: "conn-b" }), 0)
      .kind,
  ).toBe("show");
  // Another agent now occupies the pane.
  expect(
    admitConversation({ ...noSession, agent: "codex" }, witness(BOUND), 0).kind,
  ).toBe("show");
  // Chat still holds another pane's answer while its pane changes.
  expect(
    admitConversation(noSession, witness({ ...BOUND, paneId: "p2" }), 0).kind,
  ).toBe("show");
});

test("re-checks spent on a shown bound conversation keep it shown", () => {
  const delays = SESSION_RECHECK_DELAYS_MS.map((_, attempt) =>
    admitConversation(noSession, witness(BOUND), attempt),
  );
  expect(delays.map((admitted) => admitted.kind)).toEqual(
    SESSION_RECHECK_DELAYS_MS.map(() => "recheck"),
  );
  expect(
    admitConversation(
      noSession,
      witness(BOUND),
      SESSION_RECHECK_DELAYS_MS.length,
    ),
  ).toEqual({ kind: "keep" });
});

test("re-checks spent with nothing shown say so without the install command", () => {
  expect(
    admitConversation(
      noSession,
      witness(null, { leafFingerprint: "fp-1" }),
      SESSION_RECHECK_DELAYS_MS.length,
    ),
  ).toEqual({
    kind: "show",
    conversation: {
      ...noSession,
      unavailable: { reason: "session_lost", detail: SESSION_LOST_DETAIL },
    },
  });
});

test("a named binding without its record keeps its error", () => {
  const named = { ...noSession, session_binding: "reported" as const };
  expect(admitConversation(named, witness(BOUND), 0)).toEqual({
    kind: "show",
    conversation: named,
  });
});

test("other unavailable reasons are shown as they are", () => {
  const unlinked = conversation({
    status: "unavailable",
    unavailable: { reason: "codex_unlinked", detail: "Link the session." },
  });
  expect(admitConversation(unlinked, witness(BOUND), 0)).toEqual({
    kind: "show",
    conversation: unlinked,
  });
});
