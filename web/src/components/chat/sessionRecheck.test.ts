import { afterEach, expect, test } from "bun:test";
import {
  admitConversation,
  forgetSeenBound,
  SESSION_LOST_DETAIL,
  SESSION_RECHECK_DELAYS_MS,
  type SessionWitness,
} from "./sessionRecheck";
import type { Conversation } from "./types";

afterEach(forgetSeenBound);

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

const witness = (shown: Conversation | null): SessionWitness => ({
  connectionId: "conn-a",
  paneId: "p1",
  shown,
});

test("a bound pane answering no_session once is re-checked, keeping what is shown", () => {
  const shown = conversation();
  expect(admitConversation(noSession, witness(shown), 0)).toEqual({
    kind: "recheck",
    delayMs: SESSION_RECHECK_DELAYS_MS[0],
  });
  // The re-check finds the session again: it is shown.
  expect(admitConversation(shown, witness(shown), 1)).toEqual({
    kind: "show",
    conversation: shown,
  });
});

test("a pane never bound still shows the install advice", () => {
  expect(admitConversation(noSession, witness(null), 0)).toEqual({
    kind: "show",
    conversation: noSession,
  });
});

test("a pane this page saw bound is re-checked in a Chat opened later", () => {
  admitConversation(conversation(), witness(null), 0);
  expect(admitConversation(noSession, witness(null), 0).kind).toBe("recheck");
  // Another connection's pane with the same id was never seen bound.
  expect(
    admitConversation(
      noSession,
      { connectionId: "conn-b", paneId: "p1", shown: null },
      0,
    ).kind,
  ).toBe("show");
});

test("World's leaf or pane session counts as seen bound", () => {
  expect(
    admitConversation(
      noSession,
      { ...witness(null), leafFingerprint: "fp-1" },
      0,
    ).kind,
  ).toBe("recheck");
  expect(
    admitConversation(noSession, { ...witness(null), paneSession: "s-1" }, 0)
      .kind,
  ).toBe("recheck");
});

test("still no session after every re-check says so without the install command", () => {
  const shown = conversation();
  const delays = SESSION_RECHECK_DELAYS_MS.map((_, attempt) =>
    admitConversation(noSession, witness(shown), attempt),
  );
  expect(delays.map((admitted) => admitted.kind)).toEqual(
    SESSION_RECHECK_DELAYS_MS.map(() => "recheck"),
  );
  const last = admitConversation(
    noSession,
    witness(shown),
    SESSION_RECHECK_DELAYS_MS.length,
  );
  expect(last).toEqual({
    kind: "show",
    conversation: {
      ...noSession,
      unavailable: { reason: "session_lost", detail: SESSION_LOST_DETAIL },
    },
  });
});

test("another pane's shown conversation does not count as seen bound", () => {
  const otherPane = conversation({ pane_id: "p2" });
  expect(admitConversation(noSession, witness(otherPane), 0)).toEqual({
    kind: "show",
    conversation: noSession,
  });
});

test("a named binding without its record keeps its error", () => {
  const named = { ...noSession, session_binding: "reported" as const };
  expect(admitConversation(named, witness(conversation()), 0)).toEqual({
    kind: "show",
    conversation: named,
  });
  // Nor does that answer mark the pane bound for later answers.
  expect(admitConversation(noSession, witness(null), 0).kind).toBe("show");
});

test("other unavailable reasons are shown as they are", () => {
  const unlinked = conversation({
    status: "unavailable",
    unavailable: { reason: "codex_unlinked", detail: "Link the session." },
  });
  expect(admitConversation(unlinked, witness(conversation()), 0)).toEqual({
    kind: "show",
    conversation: unlinked,
  });
});
