import { expect, test } from "bun:test";
import { coalesceNestedTmux } from "./source-matching";
import { nestedFixture } from "./testing/source-matching";

test("nested sources require every identity, process, host and freshness qualification", () => {
  // Exhaust all 128 combinations at this pure publication boundary.
  for (let bits = 0; bits < 128; bits++) {
    const f = nestedFixture();
    const sameConversation = Boolean(bits & 1),
      sameNamespace = Boolean(bits & 2),
      sameHost = Boolean(bits & 4),
      current = Boolean(bits & 8),
      exactProcess = Boolean(bits & 16),
      strong = Boolean(bits & 32),
      unique = Boolean(bits & 64);
    f.agents[0]!.conversation.item =
      `${sameNamespace ? "claude" : "codex"}/${sameConversation ? "opaque-A" : "opaque-A-near"}`;
    if (!current) f.connections[1]!.stale = true;
    if (!exactProcess)
      f.claims.outer = {
        state: "unknown",
        reason: "different client",
        foreground: { pid: 6, name: "tmux" },
      };
    if (!strong)
      f.claims.inner = {
        state: "known",
        source: "launch",
        session: { kind: "id", value: "opaque-A" },
      };
    if (!unique)
      f.agents.push({
        ...f.agents[1]!,
        agent_id: "conflict",
        seat: { ...f.agents[1]!.seat!, terminal_id: "another-process" },
      });
    const result = coalesceNestedTmux(f.agents, f.connections, {
      sameHost: () => sameHost,
      claim: (id) => f.claims[id] ?? null,
    });
    const admitted =
      sameConversation &&
      sameNamespace &&
      sameHost &&
      current &&
      exactProcess &&
      strong &&
      unique;
    expect(result.agents.some((agent) => agent.agent_id === "outer")).toBe(
      !admitted,
    );
    const pane = result.connections[0]!.snapshot!.panes[0]!;
    expect((pane.facts as { kind: string }).kind).toBe(
      admitted ? "terminal" : "agent",
    );
    if (admitted) {
      expect(result.connections[0]!.actionable).toBe(true);
      expect(pane.facts).not.toHaveProperty("action_refusal");
      expect(result.connections[0]!.snapshot!.coverage.agent_panes).toBe(0);
      expect(result.connections[0]!.snapshot!.coverage.status.working).toBe(0);
      expect((pane.facts as { linked_desk: unknown }).linked_desk).toEqual({
        connection_id: "inner",
        terminal_id: "inner",
      });
    }
    expect(f.connections[0]!.snapshot!.panes[0]!.agent).toBe("claude");
  }
});

test("an outer harness process, or a missing conversation, never merges on PID or labels", () => {
  const f = nestedFixture();
  f.claims.outer = {
    state: "unknown",
    reason: "no record",
    foreground: { pid: 5, name: "claude" },
  };
  expect(
    coalesceNestedTmux(f.agents, f.connections, {
      sameHost: () => true,
      claim: (id) => f.claims[id] ?? null,
    }).agents,
  ).toHaveLength(2);
  f.agents[1]!.conversation.item = null;
  expect(
    coalesceNestedTmux(f.agents, f.connections, {
      sameHost: () => true,
      claim: (id) => f.claims[id] ?? null,
    }).agents,
  ).toHaveLength(2);
});
