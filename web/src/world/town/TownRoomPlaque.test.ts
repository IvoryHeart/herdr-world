import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Pane, Tab, Workspace } from "../../types";
import {
  projectWorldOffice,
  TOWN_PRESENTATION_BOUNDS,
} from "../herdrOfficeProjection";
import { officeReadModel } from "../officeReadModel";
import type { WorldRuntimeConnection } from "../runtimeStore";
import type { WorldAgentStatus } from "../worldObject";
import { publishedWorldObject as readWorldObject } from "../testing/publishedNames";
import type { TownRoomActions } from "./TownCanvas";
import { townModelFromProjection } from "./townModel";
import { TownRoomPlaque } from "./TownRoomPlaque";
import { TownRuntimeGlyph } from "../spatial/TownRuntimeIcon";

function roomWith(
  statuses: readonly WorldAgentStatus[],
  fields: Partial<Workspace> = {},
) {
  // Several agent-report panes share one desk, with two plain terminals too.
  const panes: Pane[] = [...statuses, null, null].map((status, index) => ({
    pane_id: `p${index}`,
    terminal_id: `term${index}`,
    workspace_id: "room",
    tab_id: "desk",
    focused: index === 0,
    agent: status === null ? "" : "claude",
    agent_status: status ?? "",
    revision: 1,
  }));
  const workspace: Workspace = {
    workspace_id: "room",
    label: "Studio",
    number: 1,
    focused: true,
    tab_count: 1,
    pane_count: panes.length,
    active_tab_id: "desk",
    agent_status: "",
    ...fields,
  };
  const tab: Tab = {
    workspace_id: "room",
    tab_id: "desk",
    label: "Desk",
    number: 1,
    focused: true,
    pane_count: panes.length,
    agent_status: "",
  };
  const connection: WorldRuntimeConnection = {
    connectionId: "host",
    label: "Host",
    source: "saved-profile",
    isDefault: true,
    state: "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale: false,
    actionable: true,
    snapshot: { workspaces: [workspace], tabs: [tab], panes, agents: [] },
  };
  return projectWorldOffice(readWorldObject([connection], "host"), 1);
}

const actions = {
  canRenameRoom: () => true,
  onRenameRoom() {},
  canCloseRoom: () => true,
  onCloseRoom() {},
} as unknown as TownRoomActions;

test.each([
  [
    [
      "working",
      "working",
      "blocked",
      "idle",
      "idle",
      "done",
      "done",
      "unknown",
    ],
    "3/8",
  ],
  [["working"], "1/1"],
  [["idle"], "0/1"],
  [["idle", "idle"], "0/2"],
  [[], "0/0"],
  [["working", "blocked", "working"], "3/3"],
  [["done", "idle", "unknown"], "0/3"],
] as const)(
  "room plaque sums the board's per-agent status counts: %j -> %s",
  async (statuses, expected) => {
    const office = roomWith(statuses);
    const room = office.rooms[0]!;
    const counts = townModelFromProjection(office).roomCounts.get(room.key)!;
    // These are the same prepared semantic contributions consumed by Town Summary/board.
    const board = officeReadModel(office).roomCounts.get(room.key) ?? {
      working: 0,
      blocked: 0,
      done: 0,
      idle: 0,
      unknown: 0,
    };
    const active = board.working + board.blocked;
    const total = Object.values(board).reduce((sum, count) => sum + count, 0);
    expect(counts.agents).toBe(statuses.length);
    expect(counts.agents).toBe(total);
    expect(counts.desks).toBe(1);
    const description = `${active} of ${total} ${total === 1 ? "agent" : "agents"} active: ${board.working} working, ${board.blocked} waiting on you`;
    const browser = new Window();
    try {
      browser.document.body.innerHTML = renderToStaticMarkup(
        createElement(TownRoomPlaque, {
          room,
          label: "Studio",
          width: 176,
          counts,
          color: null,
          actions,
        }),
      );
      const count = browser.document.querySelector(".town-room-plaque-count")!;
      expect(count.textContent).toBe(expected);
      expect(count.textContent).toBe(`${active}/${total}`);
      expect(count.getAttribute("title")).toBe(description);
      expect(count.getAttribute("aria-label")).toBe(description);
      expect(
        browser.document
          .querySelector(".town-room-plaque")!
          .getAttribute("aria-label"),
      ).toBe(`Studio: ${description}`);
      expect(count.classList.contains("is-inactive")).toBe(active === 0);
      expect(count.querySelector(".town-room-plaque-total")!.textContent).toBe(
        `/${total}`,
      );
    } finally {
      await browser.happyDOM.close();
    }
  },
);

test("a folded plaque totals hidden agents as well as its 24 visible desks", async () => {
  const statuses = Array.from({ length: 26 }, (_, index) =>
    index < 2 ? "idle" : "working",
  );
  const tabs: Tab[] = statuses.map((status, index) => ({
    workspace_id: "room",
    tab_id: `desk-${index}`,
    label: `Desk ${index + 1}`,
    number: index + 1,
    focused: index === 0,
    pane_count: 1,
    agent_status: status,
  }));
  const panes: Pane[] = tabs.map((tab, index) => ({
    pane_id: `pane-${index}`,
    terminal_id: `terminal-${index}`,
    workspace_id: "room",
    tab_id: tab.tab_id,
    agent: "claude",
    focused: index === 0,
    agent_status: statuses[index]!,
    revision: 1,
  }));
  const workspace: Workspace = {
    workspace_id: "room",
    label: "Studio",
    number: 1,
    focused: true,
    tab_count: tabs.length,
    pane_count: panes.length,
    active_tab_id: tabs[0]!.tab_id,
    agent_status: "working",
  };
  const connection: WorldRuntimeConnection = {
    connectionId: "host",
    label: "Host",
    source: "saved-profile",
    isDefault: true,
    state: "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale: false,
    actionable: true,
    snapshot: { workspaces: [workspace], tabs, panes, agents: [] },
  };
  const office = projectWorldOffice(
    readWorldObject([connection], "host"),
    1,
    null,
    TOWN_PRESENTATION_BOUNDS,
  );
  const room = office.rooms[0]!;
  const counts = townModelFromProjection(office).roomCounts.get(room.key)!;

  expect(room.desks).toHaveLength(24);
  expect(counts.agents).toBe(26);
  expect(counts.working).toBe(24);
  expect(counts.idle).toBe(2);
  const browser = new Window();
  try {
    browser.document.body.innerHTML = renderToStaticMarkup(
      createElement(TownRoomPlaque, {
        room,
        label: "Studio",
        width: 176,
        counts,
        color: null,
        actions,
      }),
    );
    expect(
      browser.document.querySelector(".town-room-plaque-count")?.textContent,
    ).toBe("24/26");
  } finally {
    await browser.happyDOM.close();
  }
});

test("a room's plaque shows its runtime as an icon that names it, beside a name read first (#1255)", async () => {
  const office = roomWith(["working"]);
  const counts = townModelFromProjection(office).roomCounts.get(
    office.rooms[0]!.key,
  )!;
  const browser = new Window();
  try {
    for (const [tag, kind] of [
      [undefined, undefined],
      ["herdr-core", "herdr-core"],
      ["Herdr TUI", "herdr"],
    ] as const) {
      browser.document.body.innerHTML = renderToStaticMarkup(
        createElement(TownRoomPlaque, {
          room: { ...office.rooms[0]!, runtimeTag: tag, runtimeKind: kind },
          label: "Studio",
          width: 176,
          counts,
          color: null,
          actions,
        }),
      );
      const plaque = browser.document.querySelector(".town-room-plaque")!;
      const heading = plaque.querySelector(".town-room-plaque-heading")!;
      const icon = heading.querySelector(".town-runtime-icon");
      // One-runtime buildings show no mark; otherwise an icon, no text tag.
      expect(icon?.getAttribute("data-runtime") ?? null).toBe(kind ?? null);
      expect(icon?.getAttribute("aria-label") ?? null).toBe(
        tag ? `Runtime: ${tag}` : null,
      );
      expect(
        icon?.querySelector(".town-runtime-tip")?.textContent ?? null,
      ).toBe(tag ?? null);
      expect(heading.querySelector(".town-room-plaque-name")!.textContent).toBe(
        "Studio",
      );
      // The heading's visible words are the name and counts, never the tag.
      const words = [...heading.children]
        .filter((child) => !child.classList.contains("town-runtime-icon"))
        .map((child) => child.textContent)
        .join(" ");
      expect(words).not.toContain(tag ?? "Herdr");
      expect(
        plaque.querySelector(".town-room-plaque-runtime-line")?.textContent ??
          null,
      ).toBe(tag ? `Runtime: ${tag}` : null);
      expect(plaque.getAttribute("aria-label")!.split(":")[0]).toBe(
        tag ? `Studio (${tag})` : "Studio",
      );
      // Its card is closed until the title is clicked.
      expect(plaque.classList.contains("is-open")).toBe(false);
      expect(plaque.getAttribute("aria-expanded")).toBe("false");
    }
  } finally {
    await browser.happyDOM.close();
  }
});

test("the two runtime icons differ in shape, not only colour", () => {
  const shapes = (kind: "herdr" | "herdr-core") =>
    [
      ...renderToStaticMarkup(
        createElement(TownRuntimeGlyph, { kind }),
      ).matchAll(/<(rect|polygon)\b/gu),
    ]
      .map((match) => match[1])
      .join(",");
  expect(shapes("herdr")).not.toContain("polygon");
  expect(shapes("herdr-core")).toContain("polygon");
});

test("a name World derived for an unnamed space reads lighter and says where it came from (#1103)", async () => {
  const browser = new Window();
  try {
    for (const [fields, derived] of [
      [{ label: "api", label_derived_from: "folder" }, true],
      [{ label: "api" }, false],
    ] as const) {
      const office = roomWith(["idle"], fields);
      const room = office.rooms[0]!;
      browser.document.body.innerHTML = renderToStaticMarkup(
        createElement(TownRoomPlaque, {
          room,
          label: room.displayLabel,
          width: 176,
          counts: townModelFromProjection(office).roomCounts.get(room.key)!,
          color: null,
          actions,
        }),
      );
      const name = browser.document.querySelector(".town-room-plaque-name")!;
      expect(name.textContent).toBe("api");
      expect(name.classList.contains("is-derived")).toBe(derived);
      expect(name.getAttribute("title")).toBe(
        derived ? "api: Named from its folder; the space has no name" : "api",
      );
    }
  } finally {
    await browser.happyDOM.close();
  }
});
