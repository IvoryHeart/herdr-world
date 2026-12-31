import { expect, test } from "bun:test";
import { townActions } from "./townCard";

const ORDER = [
  "answer",
  "chat",
  "terminal",
  "move",
  "newAgent",
  "details",
  "done",
  "team",
  "bin",
];
const agent = {
  kind: "agent" as const,
  stale: false,
  asking: true,
  finished: false,
  hasDesk: true,
};

test("every selection has the nine actions in the same places", () => {
  for (const subject of [
    agent,
    { kind: "room" as const, stale: false },
    { kind: "place" as const },
  ])
    expect(townActions(subject).map((one) => one.id)).toEqual(ORDER);
});

test("an agent's card says why what doesn't apply can't run", () => {
  const card = Object.fromEntries(
    townActions(agent).map((one) => [one.id, one]),
  );
  expect(card.answer!.why).toBeNull();
  expect(card.done!.why).toBe("Nothing to review yet");
  expect(card.terminal).toMatchObject({
    label: "Terminal",
    key: "play.terminal",
    why: null,
  });
  expect(card.move!.key).toBe("play.move");
  const away = townActions({ ...agent, stale: true });
  expect(
    away
      .filter((one) => one.why === "Its host is offline")
      .map((one) => one.id),
  ).toEqual(["answer", "chat", "terminal", "move", "done", "team", "bin"]);
});

test("a room or a building opens in the Chat place; the rest is for an agent", () => {
  const room = townActions({ kind: "room", stale: false });
  expect(room[1]).toMatchObject({ label: "Open", key: "play.open", why: null });
  expect(room[2]).toMatchObject({ label: "New shell", why: null });
  expect(room[0]!.why).toBe("For an agent, not a room");
  const place = townActions({ kind: "place" });
  expect(place[1]!.label).toBe("Open");
  expect(place.filter((one) => one.why === null)).toHaveLength(1);
});
