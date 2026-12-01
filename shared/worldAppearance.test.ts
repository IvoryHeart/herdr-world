import { expect, test } from "bun:test";
import { AVATAR_CHOICES, appearanceKey } from "./appearance";
import { STARTER_PROFILES } from "./agentProfile";
import { terminalKey } from "./relations";
import {
  inheritedColorKey,
  tabCardKey,
  workspaceColorKey,
  defaultRoomColorFor,
} from "./terminalColor";
import {
  parseWorldAppearance,
  residentShownLook,
  resolveWorldAppearance,
  type AppearanceConnection,
  type AppearanceInputs,
} from "./worldAppearance";

const rooms = new Set(["w1", "w2"]);
const key = (tab: string) => tabCardKey("tui", tab, rooms);
const connection = (
  over: Partial<AppearanceConnection> = {},
): AppearanceConnection => ({
  connection_id: "tui",
  state: "ready",
  generation: 2,
  snapshot_generation: 2,
  stale: false,
  actionable: true,
  snapshot: {
    workspaces: [{ workspace_id: "w1" }, { workspace_id: "w2" }],
    tabs: [
      { tab_id: "t1", workspace_id: "w1" },
      { tab_id: "t2", workspace_id: "w1" },
      { tab_id: "t3", workspace_id: "w2" },
      { tab_id: "t4", workspace_id: "w2" },
    ],
    panes: [
      { pane_id: "p1", terminal_id: "a", workspace_id: "w1", tab_id: "t1" },
      { pane_id: "p2", terminal_id: "b", workspace_id: "w1", tab_id: "t2" },
      { pane_id: "p3", terminal_id: "c", workspace_id: "w2", tab_id: "t3" },
      { pane_id: "p4", terminal_id: "d", workspace_id: "w2", tab_id: "t4" },
    ],
  },
  ...over,
});
const spawn = (child: string, parent: string) => ({
  child: { connection_id: "tui", terminal_id: child },
  parent: { connection_id: "tui", terminal_id: parent },
  source: "token",
  generation: 2,
  observed_at: 1,
});
const avatar = AVATAR_CHOICES[0]!;
const profile = STARTER_PROFILES.find((item) => item.harness === "claude")!;
const inputs = (
  board: Partial<AppearanceInputs["board"]> = {},
): AppearanceInputs => ({
  board: { layout: { colors: {} }, ...board },
  profileOf: (_, terminal) => (terminal === "c" ? profile : null),
});
const at = (result: ReturnType<typeof resolveWorldAppearance>, t: string) =>
  result.terminals[terminalKey({ connection_id: "tui", terminal_id: t })]!;

test("a chosen colour beats inheritance; a spawned tab shows its parent's; else its room's, else the default", () => {
  const result = resolveWorldAppearance(
    inputs({
      layout: {
        colors: {
          [key("t1")]: "red",
          [key("t2")]: "teal",
          [workspaceColorKey("tui", "w2")]: "purple",
        },
      },
      relations: {
        spawns: [spawn("b", "a"), spawn("c", "a")],
        groups: [],
      },
    }),
    [connection()],
  );
  // Own colour beats the parent's red.
  expect(at(result, "b").colour).toBe("teal");
  expect(result.colours[inheritedColorKey(key("t2"))]).toBeUndefined();
  // Spawned without its own: its parent's tab colour.
  expect(at(result, "c").colour).toBe("red");
  expect(result.colours[inheritedColorKey(key("t3"))]).toBe("red");
  // Neither: its room's colour.
  expect(at(result, "d").colour).toBe("purple");
  // A room without a colour shows its default.
  const plain = resolveWorldAppearance(inputs(), [connection()]);
  expect(at(plain, "a").colour).toBe(
    defaultRoomColorFor(workspaceColorKey("tui", "w1")),
  );
});

test("a look is the pane's avatar, else its profile's, else none; a tab's status is published on its agents", () => {
  const record = {
    connection_id: "tui",
    kind: "pane" as const,
    native_id: "p1",
    witness: ["a"],
  };
  const tab = {
    connection_id: "tui",
    kind: "tab" as const,
    native_id: "t1",
    witness: ["a"],
    color_key: key("t1"),
  };
  const board = inputs({
    appearance: {
      [appearanceKey(record)]: { ...record, avatar: avatar.id },
      [appearanceKey(tab)]: { ...tab, status: "reviewing" },
    },
  }).board;
  const result = resolveWorldAppearance({ ...inputs(), board }, [connection()]);
  expect(at(result, "a")).toMatchObject({
    look: avatar.look,
    avatar: avatar.id,
    status_text: "reviewing",
  });
  expect(at(result, "b")).toMatchObject({ avatar: null, status_text: null });
  expect(at(result, "c")).toMatchObject({
    look: profile.look,
    profile_id: profile.id,
  });
  expect(at(result, "d").look).toBeNull();
  // A stale host's avatar is not shown: its occupant is unproven.
  const stale = resolveWorldAppearance({ ...inputs(), board }, [
    connection({ stale: true }),
  ]);
  expect(at(stale, "a")).toMatchObject({ look: null, status_text: null });
});

test("the published appearance parses leniently", () => {
  expect(parseWorldAppearance(null)).toBeNull();
  expect(
    parseWorldAppearance({
      colours: { a: "red", b: "chartreuse" },
      terminals: {
        x: {
          colour: "blue",
          look: profile.look,
          profile_id: "p",
          avatar: avatar.id,
          status_text: "busy",
        },
        y: { colour: "nope", look: { skin: 1 }, status_text: 3 },
      },
    }),
  ).toEqual({
    colours: { a: "red" },
    terminals: {
      x: {
        colour: "blue",
        look: profile.look,
        profile_id: "p",
        avatar: avatar.id,
        status_text: "busy",
      },
      y: {
        colour: null,
        look: null,
        profile_id: null,
        avatar: null,
        status_text: null,
      },
    },
  });
});

test("a resident shows its own look, else its profile's now, else its harness's, else the default", () => {
  const other = { ...profile, id: "other", name: "Other", harness: "codex" };
  const kept = { profile_id: null, look: profile.look };
  expect(residentShownLook({ harness: null, appearance: kept }, [])).toEqual({
    look: profile.look,
    source: "own",
  });
  expect(
    residentShownLook(
      {
        harness: null,
        appearance: { profile_id: profile.id, look: null },
      },
      [profile],
    ),
  ).toEqual({ look: profile.look, source: "profile", profile: profile.name });
  expect(
    residentShownLook(
      { harness: null, appearance: { profile_id: null, look: null } },
      [profile],
    ),
  ).toEqual({ look: null, source: "own" });
  expect(
    residentShownLook({ harness: "codex", appearance: null }, [profile, other]),
  ).toEqual({ look: other.look, source: "harness", profile: "Other" });
  expect(residentShownLook({ harness: "pi", appearance: null }, [])).toEqual({
    look: null,
    source: "default",
  });
});
