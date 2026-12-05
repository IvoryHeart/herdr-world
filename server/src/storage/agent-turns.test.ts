import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openWorldWriter } from "./world-writer";
import type { AgentStoreOperation, AgentWriteResult } from "./agent-store";
import { AGENT_TURN_LIMIT, agentTurn, type AgentTurn } from "./agent-turns";
import type { AgentObservation } from "../world/agent-resolver";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function fresh() {
  const root = mkdtempSync(join(tmpdir(), "agent-turns-"));
  roots.push(root);
  const database = join(root, "world.sqlite");
  return () =>
    openWorldWriter(database, join(root, "ledger.json"), 1000, "synthetic");
}
type Writer = ReturnType<ReturnType<typeof fresh>>;
function write(writer: Writer, operation: AgentStoreOperation, at: number) {
  const [result] = writer.batch(
    [{ ticket: 0, request: { type: "agents", operation } }],
    at,
  );
  expect(result!.error).toBeUndefined();
  return result!.result as AgentWriteResult;
}
/** Seats one synthetic agent in each terminal, as a herdr-core read does. */
const seat = (writer: Writer, terminals: string[], at = 1000) =>
  write(
    writer,
    {
      type: "observe",
      adapter: "herdr-core",
      observation: {
        connection_id: "core",
        generation: 1,
        terminals,
        occupants: terminals.map((terminal_id) => ({
          terminal_id,
          harness: "claude",
          folder: "/work/synthetic",
          conversation: null,
          source: null,
        })),
      } satisfies AgentObservation,
    },
    at,
  ).changed;
const turn = (terminal_id: string, at: number): AgentTurn => ({
  connection_id: "core",
  generation: 4,
  terminal_id,
  session: null,
  occupant: `program-${terminal_id}`,
  status: "idle",
  finished_at: at,
  blocked_at: null,
});
const save = (
  writer: Writer,
  turns: { terminal_id: string; turn: AgentTurn | null }[],
  at: number,
) =>
  write(writer, { type: "turns", connection_id: "core", turns }, at).unseated;

test("a seated agent's turn survives a writer restart; an unseated terminal is returned", () => {
  const open = fresh();
  let writer = open();
  seat(writer, ["t1"]);
  expect(
    save(
      writer,
      [
        { terminal_id: "t1", turn: turn("t1", 2000) },
        { terminal_id: "t2", turn: turn("t2", 2000) },
      ],
      2000,
    ),
  ).toEqual(["t2"]);
  writer.close();
  writer = open();
  expect(writer.read().agentTurns).toEqual([turn("t1", 2000)]);
  // A cleared turn deletes the row.
  save(writer, [{ terminal_id: "t1", turn: null }], 3000);
  expect(writer.read().agentTurns).toEqual([]);
  writer.close();
});

test("a turn naming another terminal or with a bad shape is refused", () => {
  const writer = fresh()();
  seat(writer, ["t1"]);
  const [result] = writer.batch(
    [
      {
        ticket: 0,
        request: {
          type: "agents",
          operation: {
            type: "turns",
            connection_id: "core",
            turns: [{ terminal_id: "t1", turn: turn("t9", 2000) }],
          },
        },
      },
    ],
    2000,
  );
  expect(result!.error).toBeDefined();
  expect(() => agentTurn({ ...turn("t1", 1), status: "unknown" })).toThrow();
  expect(() => agentTurn({ ...turn("t1", 1), occupant: "" })).toThrow();
  writer.close();
});

test("an ended agent's turn is not read back", () => {
  const writer = fresh()();
  const [agent] = seat(writer, ["t1"]);
  save(writer, [{ terminal_id: "t1", turn: turn("t1", 2000) }], 2000);
  write(writer, { type: "end", agent: agent!.id }, 3000);
  expect(writer.read().agentTurns).toEqual([]);
  writer.close();
});

test("past the per-connection limit the least recently changed turns are dropped", () => {
  const writer = fresh()();
  const terminals = Array.from(
    { length: AGENT_TURN_LIMIT + 2 },
    (_, index) => `t${index}`,
  );
  seat(writer, terminals);
  // Each turn changes one millisecond after the one before it.
  terminals.forEach((terminal_id, index) =>
    save(
      writer,
      [{ terminal_id, turn: turn(terminal_id, 5000) }],
      2000 + index,
    ),
  );
  const kept = writer.read().agentTurns!.map((saved) => saved.terminal_id);
  expect(kept).toHaveLength(AGENT_TURN_LIMIT);
  expect(kept).not.toContain("t0");
  expect(kept).not.toContain("t1");
  expect(kept[0]).toBe("t2");
  expect(kept.at(-1)).toBe(terminals.at(-1));
  writer.close();
});
