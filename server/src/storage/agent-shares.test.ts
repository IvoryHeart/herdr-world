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
  send: null,
  shared_at: at,
  expires_at: at + 86_400_000,
  connection_id: "core",
  terminal_id,
  stored: "/tmp/herdr-world-uploads-1/upload-abc/shot.png",
  stored_id: "64768:1234:1765800000000000000",
  source: "/work/synthetic/shot.png",
});
const save = (
  writer: Writer,
  terminal_id: string,
  agent: string,
  shares: AgentShare[],
  at = 2000,
) =>
  write(
    writer,
    { type: "shares", connection_id: "core", terminal_id, agent, shares },
    at,
  ).shares!;

test("a share is saved on the seated agent and read back after a restart; an unseated terminal saves nothing", () => {
  const open = fresh();
  let writer = open();
  const [agent] = seat(writer, ["t1"]);
  const first = share("t1", 2000);
  expect(save(writer, "t1", agent!.id, [first])).toEqual({
    agent: agent!.id,
    shares: [first],
  });
  expect(save(writer, "t2", agent!.id, [share("t2", 2000)])).toEqual({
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

test("past the per-agent limit only expired records go, oldest first; a live one is never dropped", () => {
  const writer = fresh()();
  const [agent] = seat(writer, ["t1"]);
  const id = agent!.id;
  const DAY = 86_400_000;
  // Two old records, expired by the time the rest are shared.
  const old = [share("t1", 1000), share("t1", 1001)];
  for (const one of old) save(writer, "t1", id, [one], 1000);
  const now = 1001 + DAY;
  const live = Array.from({ length: AGENT_SHARE_LIMIT - 1 }, (_, i) =>
    share("t1", now + i),
  );
  for (const one of live) save(writer, "t1", id, [one], now + 100);
  // Past the limit by one: the oldest expired record went.
  let kept = writer.read().agentShares![0]!.shares;
  expect(kept).toHaveLength(AGENT_SHARE_LIMIT);
  expect(kept.map((one) => one.id)).not.toContain(old[0]!.id);
  expect(kept.map((one) => one.id)).toContain(old[1]!.id);
  // One more live record still fits by dropping the other expired one.
  const last = share("t1", now + 200);
  expect(save(writer, "t1", id, [last], now + 200).agent).toBe(id);
  kept = writer.read().agentShares![0]!.shares;
  expect(kept).toHaveLength(AGENT_SHARE_LIMIT);
  expect(kept[0]).toEqual(last);
  expect(kept.map((one) => one.id)).not.toContain(old[1]!.id);
  // At the limit with only live records, a new share is refused and no
  // live record becomes inaccessible.
  const refused = save(writer, "t1", id, [share("t1", now + 300)], now + 300);
  expect(refused).toEqual({ agent: id, shares: [], full: true });
  expect(writer.read().agentShares![0]!.shares).toEqual(kept);
  writer.close();
});

test("a seat replaced while the files were copied saves nothing at commit", () => {
  const writer = fresh()();
  const [first] = seat(writer, ["t1"]);
  write(writer, { type: "end", agent: first!.id }, 1500);
  const [second] = seat(writer, ["t1"], 1600);
  expect(second!.id).not.toBe(first!.id);
  // The share was admitted for the first agent: the second never gets it.
  expect(save(writer, "t1", first!.id, [share("t1", 2000)])).toEqual({
    agent: null,
    shares: [],
  });
  expect(writer.read().agentShares).toEqual([]);
  expect(save(writer, "t1", second!.id, [share("t1", 2000)]).agent).toBe(
    second!.id,
  );
  writer.close();
});

test("a share naming another terminal, or a bad record, is refused", () => {
  const writer = fresh()();
  const [agent] = seat(writer, ["t1"]);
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
            agent: agent!.id,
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
  expect(() => agentShare({ ...share("t1", 1), stored_id: "x" })).toThrow();
  expect(() =>
    agentShare({ ...share("t1", 1), send: { artefact: "x", made_at: "1" } }),
  ).toThrow();
  writer.close();
});

test("a share keeps the native send it came from; a record saved before sends reads back with none (#1983)", () => {
  const send = {
    artefact: "artefact-0123456789abcdef",
    made_at: "2026-12-31T10:00:00.000Z",
  };
  expect(agentShare({ ...share("t1", 1), send }).send).toEqual(send);
  const before: Record<string, unknown> = { ...share("t1", 1) };
  delete before.send;
  expect(agentShare(before).send).toBeNull();
});

test("an ended agent's shares are not read back", () => {
  const writer = fresh()();
  const [agent] = seat(writer, ["t1"]);
  save(writer, "t1", agent!.id, [share("t1", 2000)]);
  write(writer, { type: "end", agent: agent!.id }, 3000);
  expect(writer.read().agentShares).toEqual([]);
  writer.close();
});
