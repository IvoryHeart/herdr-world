import { expect, test } from "bun:test";
import { createSessionLossLog } from "./session-loss-log";

test("a pane Herdr stops reporting a session for is logged once at info", () => {
  const lines: [string, Record<string, unknown> | undefined][] = [];
  const observe = createSessionLossLog({
    info: (message, fields) => lines.push([message, fields]),
  });
  const bound = {
    agent: "claude",
    agent_status: "working",
    agent_session: { kind: "id", value: "synthetic-session" },
  };
  const lost = { agent: "claude", agent_status: "done" };

  // Never bound: no session is no loss.
  observe("p-new", lost);
  observe("p-new", lost);
  // Bound, then lost twice, then bound and lost again.
  observe("p-1", bound);
  observe("p-1", lost);
  observe("p-1", lost);
  observe("p-1", bound);
  observe("p-1", lost);
  // A shell pane or a failed read says nothing about the session.
  observe("p-1", null);

  expect(lines).toEqual([
    [
      "Herdr stopped reporting an agent session",
      { pane: "p-1", agent: "claude", agent_status: "done" },
    ],
    [
      "Herdr stopped reporting an agent session",
      { pane: "p-1", agent: "claude", agent_status: "done" },
    ],
  ]);
});
