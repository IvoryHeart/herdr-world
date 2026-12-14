import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENT_SHARE_LIMIT } from "../../../shared/worldShares";
import { openWorldWriter } from "./world-writer";
import type { AgentStoreOperation, AgentWriteResult } from "./agent-store";
import { agentShare, type AgentShare } from "./agent-shares";
import type { AgentObservation } from "../world/agent-resolver";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function fresh() {
  const root = mkdtempSync(join(tmpdir(), "agent-shares-"));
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

let next = 0;
const share = (terminal_id: string, at: number): AgentShare => ({
  id: `share-${(next++).toString(16).padStart(20, "0")}`,
  name: "shot.png",
  size: 12,
  type: "image/png",
  kind: "image",
  caption: "Before vs after",
  by: "agent",
  shared_at: at,
  expires_at: at + 86_400_000,
  connection_id: "core",
  terminal_id,
  stored: "/tmp/herdr-world-uploads-1/upload-abc/shot.png",
  source: "/work/synthetic/shot.png",
});
const save = (writer: Writer, terminal_id: string, shares: AgentShare[]) =>
  write(
    writer,
    { type: "shares", connection_id: "core", terminal_id, shares },
    2000,
  ).shares!;

test("a share is saved on the seated agent and read back after a restart; an unseated terminal saves nothing", () => {
  const open = fresh();
  let writer = open();
  const [agent] = seat(writer, ["t1"]);
  const first = share("t1", 2000);
  expect(save(writer, "t1", [first])).toEqual({
    agent: agent!.id,
    shares: [first],
  });
  expect(save(writer, "t2", [share("t2", 2000)])).toEqual({
    agent: null,
    shares: [],
  });
  writer.close();
  writer = open();
  expect(writer.read().agentShares).toEqual([
    { agent: agent!.id, shares: [first] },
  ]);
  writer.close();
});

test("past the per-agent limit the oldest records go first", () => {
  const writer = fresh()();
  seat(writer, ["t1"]);
  const all = Array.from({ length: AGENT_SHARE_LIMIT + 2 }, (_, i) =>
    share("t1", 10_000 + i),
  );
  for (const one of all) save(writer, "t1", [one]);
  const kept = writer.read().agentShares![0]!.shares;
  expect(kept).toHaveLength(AGENT_SHARE_LIMIT);
  // Newest first; the two oldest left.
  expect(kept[0]).toEqual(all.at(-1)!);
  expect(kept.map((one) => one.id)).not.toContain(all[0]!.id);
  expect(kept.map((one) => one.id)).not.toContain(all[1]!.id);
  writer.close();
});

test("a share naming another terminal, or a bad record, is refused", () => {
  const writer = fresh()();
  seat(writer, ["t1"]);
  const [result] = writer.batch(
    [
      {
        ticket: 0,
        request: {
          type: "agents",
          operation: {
            type: "shares",
            connection_id: "core",
            terminal_id: "t1",
            shares: [share("t9", 2000)],
          },
        },
      },
    ],
    2000,
  );
  expect(result!.error).toBeDefined();
  expect(() => agentShare({ ...share("t1", 1), stored: "relative" })).toThrow();
  expect(() => agentShare({ ...share("t1", 1), id: "share-../x" })).toThrow();
  expect(() => agentShare({ ...share("t1", 1), kind: "script" })).toThrow();
  writer.close();
});

test("an ended agent's shares are not read back", () => {
  const writer = fresh()();
  const [agent] = seat(writer, ["t1"]);
  save(writer, "t1", [share("t1", 2000)]);
  write(writer, { type: "end", agent: agent!.id }, 3000);
  expect(writer.read().agentShares).toEqual([]);
  writer.close();
});
