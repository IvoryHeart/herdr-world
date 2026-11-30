import { describe, expect, test } from "bun:test";
import {
  BoardStore,
  emptyBoardDocument,
  type BoardDocument,
} from "../world/board-store";
import {
  WorldCommandRefused,
  WorldCommands,
  parseWorldCommand,
  type WorldCommandInput,
} from "../world/commands";
import type { AgentsPort } from "../storage/agent-store";
import { AVATAR_CHOICES } from "../../../shared/appearance";
import {
  hostColorKey,
  tabCardKey,
  workspaceColorKey,
} from "../../../shared/terminalColor";
import { resolveWorldAppearance } from "../../../shared/worldAppearance";
import { terminalKey } from "../../../shared/relations";
import { appearanceInputs } from "./world-appearance";
import { createWorldColours } from "./world-colours";

// Synthetic host "tui": room w1, tab t1 seating agent a-1 on terminal x,
// tab t2 with terminals y and z.
type Row = Record<string, unknown>;
function harness() {
  let saved: BoardDocument = emptyBoardDocument();
  const board = new BoardStore({
    read: () => saved,
    commit: (document) => void (saved = document),
  });
  let panes: Row[] = [
    { workspace_id: "w1", tab_id: "t1", pane_id: "p1", terminal_id: "x" },
    { workspace_id: "w1", tab_id: "t2", pane_id: "p2", terminal_id: "y" },
    { workspace_id: "w1", tab_id: "t2", pane_id: "p3", terminal_id: "z" },
  ];
  const topology = () => ({
    rooms: [{ workspace_id: "w1", label: "Room" }],
    tabs: [...new Set(panes.map((pane) => pane.tab_id))].map((tab_id) => ({
      tab_id,
    })),
    panes,
  });
  const published: number[] = [];
  // Agent a-1 in terminal x; its own colour, look and status (8.2).
  const own: Record<string, string | null> = {};
  const agents = {
    list: () => [
      {
        id: "a-1",
        seat: { connection_id: "tui", terminal_id: "x" },
        ...(Object.keys(own).length ? { appearance: { ...own } } : {}),
      },
    ],
    appearance: async (agent: string, field: string, value: string | null) => {
      if (agent === "a-1") own[field] = value;
      return [];
    },
  } as unknown as AgentsPort;
  const colours = createWorldColours({
    snapshots: {
      topology: (id, generation) =>
        id === "tui" && generation === 1 ? topology() : null,
    },
    board: () => board,
    publishBoard: (revision) => void published.push(revision),
    agents: () => agents,
  });
  const commands = new WorldCommands({
    now: () => 1,
    runtime: (id) => (id === "tui" ? "herdr" : null),
    rooms: () => topology().rooms,
    own: (entity, field) => colours.own(entity, field),
    send: (command) => colours.send(command),
    acknowledged: () => 1,
    publish: () => undefined,
    record: async () => undefined,
    after: () => () => undefined,
  });
  let id = 0;
  const submit = (
    entity: Record<string, unknown>,
    field: string,
    expected: string,
    value: string,
  ) =>
    commands.submit(
      parseWorldCommand({
        id: `c${++id}`,
        entity: { connection_id: "tui", generation: 1, ...entity },
        field,
        expected,
        value,
      }) as WorldCommandInput,
    );
  const resolved = () =>
    resolveWorldAppearance(appearanceInputs(board.get(), null, agents.list()), [
      {
        connection_id: "tui",
        generation: 1,
        snapshot: {
          workspaces: [{ workspace_id: "w1" }],
          tabs: topology().tabs,
          panes,
        },
      },
    ]);
  return {
    submit,
    board,
    published,
    resolved,
    movePanes: (next: Row[]) => void (panes = next),
  };
}

const rooms = new Set(["w1"]);
const avatar = AVATAR_CHOICES[0]!.id;

describe("colour, status and look through World", () => {
  test("a host's, room's and tab's colour commit to World's store and settle as stored", async () => {
    const h = harness();
    await expect(
      h.submit({ kind: "tab", tab_id: "t2" }, "colour", "", "teal"),
    ).resolves.toMatchObject({ state: "stored", observed: "teal" });
    await h.submit({ kind: "room", room_id: "w1" }, "colour", "", "red");
    await h.submit({ kind: "host" }, "colour", "", "blue");
    expect(h.board.get().layout.colors).toEqual({
      [tabCardKey("tui", "t2", rooms)]: "teal",
      [workspaceColorKey("tui", "w1")]: "red",
      [hostColorKey("tui")]: "blue",
    });
    expect(h.published).toHaveLength(3);
    // Every agent in the tab shows it; "" clears it back to the room's.
    const shown = (terminal: string) =>
      h.resolved().terminals[
        terminalKey({ connection_id: "tui", terminal_id: terminal })
      ]!.colour;
    expect([shown("y"), shown("z"), shown("x")]).toEqual([
      "teal",
      "teal",
      "red",
    ]);
    await h.submit({ kind: "tab", tab_id: "t2" }, "colour", "teal", "");
    expect(shown("y")).toBe("red");
  });

  test("a tab's status and an agent's look are published on its agents", async () => {
    const h = harness();
    await h.submit(
      { kind: "tab", tab_id: "t2" },
      "status_text",
      "",
      " reviewing ",
    );
    await h.submit({ kind: "agent", agent_id: "a-1" }, "look", "", avatar);
    const at = (terminal: string) =>
      h.resolved().terminals[
        terminalKey({ connection_id: "tui", terminal_id: terminal })
      ]!;
    expect(at("y")).toMatchObject({ status_text: "reviewing", avatar: null });
    expect(at("x")).toMatchObject({ status_text: null, avatar });
    // A new occupant of the seat never inherits the look.
    h.movePanes([
      { workspace_id: "w1", tab_id: "t1", pane_id: "p1", terminal_id: "q" },
    ]);
    expect(at("q").avatar).toBeNull();
  });

  test("an agent keeps its own colour, look and status when Herdr moves its pane", async () => {
    const h = harness();
    await h.submit({ kind: "tab", tab_id: "t1" }, "colour", "", "pink");
    await h.submit(
      { kind: "tab", tab_id: "t1" },
      "status_text",
      "",
      "Reviewing",
    );
    await h.submit({ kind: "agent", agent_id: "a-1" }, "look", "", avatar);
    // Herdr moves terminal x to a new tab and pane: the Board rows stay
    // keyed by t1 and p1, and the agent's own values go with it.
    h.movePanes([
      { workspace_id: "w1", tab_id: "t9", pane_id: "p9", terminal_id: "x" },
      { workspace_id: "w1", tab_id: "t2", pane_id: "p2", terminal_id: "y" },
    ]);
    const moved = h.resolved();
    expect(
      moved.terminals[terminalKey({ connection_id: "tui", terminal_id: "x" })],
    ).toMatchObject({ colour: "pink", avatar, status_text: "Reviewing" });
    expect(moved.colours[tabCardKey("tui", "t9", rooms)]).toBe("pink");
    // World compares with what the views show there, and clearing it
    // returns the agent to its room's colour.
    await expect(
      h.submit({ kind: "tab", tab_id: "t9" }, "colour", "", "teal"),
    ).rejects.toThrow("changed since you looked");
    await h.submit({ kind: "tab", tab_id: "t9" }, "colour", "pink", "");
    expect(
      h.resolved().terminals[
        terminalKey({ connection_id: "tui", terminal_id: "x" })
      ]!.colour,
    ).not.toBe("pink");
  });

  test("World refuses a value that changed since the caller saw it, a gone entity and a bad value", async () => {
    const h = harness();
    await h.submit({ kind: "room", room_id: "w1" }, "colour", "", "red");
    await expect(
      h.submit({ kind: "room", room_id: "w1" }, "colour", "", "teal"),
    ).rejects.toThrow("The room's colour changed since you looked");
    await expect(
      h.submit({ kind: "room", room_id: "gone" }, "colour", "", "teal"),
    ).rejects.toThrow("That room no longer exists.");
    await expect(
      h.submit({ kind: "agent", agent_id: "nobody" }, "look", "", avatar),
    ).rejects.toThrow("That agent no longer exists.");
    expect(() =>
      parseWorldCommand({
        id: "x",
        entity: {
          kind: "tab",
          connection_id: "tui",
          generation: 1,
          tab_id: "t1",
        },
        field: "colour",
        expected: "",
        value: "chartreuse",
      }),
    ).toThrow("invalid World colour command");
    // A look belongs to an agent, a status to a tab, a colour never to an agent.
    for (const [kind, field] of [
      ["tab", "look"],
      ["agent", "status_text"],
      ["agent", "colour"],
      ["host", "name"],
    ])
      expect(() =>
        parseWorldCommand({
          id: "x",
          entity: {
            kind,
            connection_id: "tui",
            generation: 1,
            tab_id: "t1",
            agent_id: "a-1",
          },
          field,
          expected: "",
          value: "",
        }),
      ).toThrow();
    expect(() =>
      parseWorldCommand({
        id: "x",
        entity: {
          kind: "tab",
          connection_id: "tui",
          generation: 1,
          tab_id: "t1",
        },
        field: "status_text",
        expected: "",
        value: "x".repeat(161),
      }),
    ).toThrow(WorldCommandRefused);
  });
});
