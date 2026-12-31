import { describe, expect, test } from "bun:test";
import { PLAY_ACTION_IDS, playActions, type PlaySubject } from "./playTable";

type Agent = Extract<PlaySubject, { kind: "agent" }>;
const agent = (own: Partial<Agent> = {}): Agent => ({
  kind: "agent",
  stale: false,
  viewOnly: null,
  asking: false,
  finished: false,
  canChat: true,
  hasDetails: true,
  hasDesk: true,
  newAgent: null,
  binnable: true,
  ...own,
});
const robot = { kind: "robot", terminal: false, lastRun: true, handler: false };

/** What runs, and why the rest doesn't. */
const read = (subject: PlaySubject) =>
  Object.fromEntries(
    playActions(subject).map(({ id, why }) => [id, why ?? "runs"]),
  );
const running = (subject: PlaySubject) =>
  playActions(subject)
    .filter(({ why }) => why === null)
    .map(({ id }) => id);

describe("the card's one table", () => {
  test("every kind has the same nine places, in the same order", () => {
    for (const subject of [
      agent(),
      agent({ stale: true }),
      { kind: "room", stale: false, newAgent: null, shell: null },
      { kind: "place", name: "Library" },
      robot,
    ] as PlaySubject[]) {
      const actions = playActions(subject);
      expect(actions.map(({ id }) => id)).toEqual(PLAY_ACTION_IDS);
      // Dimmed never means silent.
      for (const { why } of actions) expect(why).not.toBe("");
    }
  });
  test("an agent that asks can be answered; one that doesn't says so", () => {
    expect(read(agent({ asking: true })).answer).toBe("runs");
    expect(read(agent()).answer).toBe("It isn't asking anything");
  });
  test("only finished work is marked done", () => {
    expect(read(agent({ finished: true })).done).toBe("runs");
    expect(read(agent()).done).toBe("Nothing to review yet");
  });
  test("an offline agent takes nothing but its last known details", () => {
    expect(
      running(agent({ stale: true, asking: true, finished: true })),
    ).toEqual(["newAgent", "details"]);
  });
  test("an agent World only watches says why, and still shows its terminal", () => {
    const reason = "World only watches this agent";
    const watched = read(
      agent({
        asking: true,
        finished: true,
        canChat: false,
        viewOnly: { reason, watch: true },
      }),
    );
    expect(watched).toMatchObject({
      answer: reason,
      chat: reason,
      terminal: "runs",
      done: reason,
    });
    expect(read(agent({ viewOnly: { reason, watch: false } })).terminal).toBe(
      reason,
    );
  });
  test("a room opens, takes an agent and a shell, each with its reason", () => {
    expect(
      running({ kind: "room", stale: false, newAgent: null, shell: null }),
    ).toEqual(["chat", "terminal", "newAgent"]);
    expect(
      read({
        kind: "room",
        stale: false,
        newAgent: "This host starts no agents",
        shell: "No shell here",
      }),
    ).toMatchObject({
      newAgent: "This host starts no agents",
      terminal: "No shell here",
    });
  });
  test("a building opens, and nothing else", () => {
    expect(running({ kind: "place", name: "Library" })).toEqual(["chat"]);
  });
  test("a robot is never messaged, moved or stopped", () => {
    expect(running(robot as PlaySubject)).toEqual(["details"]);
    expect(
      running({ kind: "robot", terminal: true, lastRun: true, handler: true }),
    ).toEqual(["chat", "terminal", "details"]);
  });
});
