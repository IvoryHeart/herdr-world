import { expect, test } from "bun:test";
import {
  WORLD_COMMAND_LIMITS,
  WorldCommandRefused,
  WorldCommands,
  parseWorldCommand,
  type PublishedCommand,
  type WorldCommandInput,
} from "./commands";

/**
 * Tab and agent renames as World commands (world-one-object 5.2): the name
 * World publishes now is checked, a World-owned name settles `stored` on
 * commit, and a plain Herdr tab settles by the read after the
 * acknowledgement against its label.
 */

function harness() {
  let epoch = 0;
  const names = new Map<string, string | null | WorldCommandRefused>([
    ["tab:tab1", "main"],
    ["agent:a1", "claude"],
  ]);
  const sent: WorldCommandInput[] = [];
  const recorded: PublishedCommand[] = [];
  let publishes = 0;
  const commands = new WorldCommands({
    now: () => 1_000,
    runtime: (id) => (id === "alpha" ? "herdr" : null),
    rooms: () => [],
    named: (entity) =>
      names.get(
        entity.kind === "tab"
          ? `tab:${entity.tab_id}`
          : `agent:${entity.agent_id}`,
      ),
    async send(command) {
      sent.push(command);
      return command.entity.kind === "agent" ? "stored" : undefined;
    },
    acknowledged: () => ++epoch,
    publish: () => void (publishes += 1),
    record: async (command) => void recorded.push(command),
    after: () => () => {},
  });
  return {
    commands,
    names,
    sent,
    recorded,
    publishes: () => publishes,
    epoch: () => epoch,
  };
}

const tab = (over: Partial<WorldCommandInput> = {}): WorldCommandInput => ({
  id: over.id ?? "t-1",
  entity: {
    kind: "tab",
    connection_id: "alpha",
    generation: 1,
    tab_id: "tab1",
  },
  field: "name",
  expected: over.expected ?? "main",
  value: over.value ?? "Reviews",
});
const agent = (over: Partial<WorldCommandInput> = {}): WorldCommandInput => ({
  id: over.id ?? "a-1",
  entity: {
    kind: "agent",
    connection_id: "alpha",
    generation: 1,
    agent_id: "a1",
  },
  field: "name",
  expected: over.expected ?? "claude",
  value: over.value ?? "Reviewer",
});

test("an agent rename settles stored on World's commit", async () => {
  const h = harness();
  const answer = await h.commands.submit(agent());
  expect(answer).toMatchObject({ state: "stored", observed: "Reviewer" });
  expect(h.sent).toHaveLength(1);
  expect(h.recorded.map((each) => each.state)).toEqual(["accepted", "stored"]);
  expect(h.publishes()).toBe(1);
  // No acknowledgement: nothing waits on a runtime read.
  expect(h.epoch()).toBe(0);
});

test("a plain Herdr tab settles by the read after the acknowledgement", async () => {
  const h = harness();
  expect((await h.commands.submit(tab())).state).toBe("sent");
  const read = (at: number, label: string) =>
    h.commands.admittedRead({
      connectionId: "alpha",
      generation: 1,
      epoch: at,
      panes: [],
      rooms: [],
      tabs: [{ tab_id: "tab1", label }],
    });
  expect(read(h.epoch() - 1, "main")).toBe(false);
  expect(read(h.epoch(), "Reviews")).toBe(true);
  expect(h.commands.published()[0]).toMatchObject({
    state: "observed",
    observed: "Reviews",
  });
});

test("a name that changed since the view showed it is refused, nothing sent", async () => {
  const h = harness();
  h.names.set("agent:a1", "Planner");
  await expect(h.commands.submit(agent())).rejects.toThrow(
    "The agent's name changed since you looked",
  );
  h.names.delete("tab:tab1");
  await expect(h.commands.submit(tab())).rejects.toThrow(
    "That tab no longer exists.",
  );
  h.names.set("tab:tab1", new WorldCommandRefused("The host reconnected."));
  await expect(h.commands.submit(tab())).rejects.toThrow(
    "The host reconnected.",
  );
  expect(h.sent).toEqual([]);
  expect(h.recorded).toEqual([]);
});

test("parses tab and agent entities and bounds their names", () => {
  const base = {
    id: "x",
    field: "name",
    expected: "old",
    value: "  New  ",
  };
  expect(
    parseWorldCommand({
      ...base,
      entity: {
        kind: "agent",
        connection_id: "alpha",
        generation: 2,
        agent_id: "a1",
      },
    }),
  ).toMatchObject({
    entity: { kind: "agent", agent_id: "a1", generation: 2 },
    value: "New",
  });
  expect(() =>
    parseWorldCommand({
      ...base,
      value: "x".repeat(WORLD_COMMAND_LIMITS.name + 1),
      entity: {
        kind: "tab",
        connection_id: "alpha",
        generation: 1,
        tab_id: "t",
      },
    }),
  ).toThrow("A tab name has at most 100 characters.");
  expect(() =>
    parseWorldCommand({
      ...base,
      entity: {
        kind: "pane",
        connection_id: "alpha",
        generation: 1,
        pane_id: "p",
      },
    }),
  ).toThrow("invalid World command");
});
