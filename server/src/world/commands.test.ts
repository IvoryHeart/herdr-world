import { describe, expect, test } from "bun:test";
import {
  WORLD_COMMAND_LIMITS,
  WorldCommandRefused,
  WorldCommands,
  parseWorldCommand,
  type PlacementSent,
  type PublishedCommand,
  type WorldCommandInput,
} from "./commands";

type Room = { workspace_id: string; label: string };

/** Synthetic ports: one Herdr host "alpha" and one core host "core-a". */
function harness() {
  let now = 1_000;
  let epoch = 0;
  const rooms = new Map<string, Room[]>([
    ["alpha", [{ workspace_id: "w1", label: "Old" }]],
    ["core-a", [{ workspace_id: "hc:w1", label: "Old" }]],
  ]);
  const sent: WorldCommandInput[] = [];
  const recorded: PublishedCommand[] = [];
  const timers: { at: number; run: () => void; cancelled: boolean }[] = [];
  let publishes = 0;
  let recordFails = false;
  /** Tabs pinned now: a Herdr tab's pin is stored, a core tab's observed. */
  const pins = new Set<string>();
  let send: (command: WorldCommandInput) => Promise<void | "stored"> = async (
    command,
  ) => {
    sent.push(command);
  };
  const commands = new WorldCommands({
    now: () => now,
    runtime: (id) =>
      id === "alpha" ? "herdr" : id === "core-a" ? "herdr-core" : null,
    rooms: (id, generation) =>
      generation === 1 ? (rooms.get(id) ?? null) : null,
    pinned: (entity) =>
      entity.connection_id === "gone"
        ? new WorldCommandRefused("synthetic: not seen")
        : entity.kind === "tab" && entity.tab_id === "missing"
          ? undefined
          : (String(pins.has(`${entity.connection_id}:${entity.kind}`)) as
              | "true"
              | "false"),
    observedPin: (entity, read) =>
      read.panes.length
        ? (String(pins.has(`${entity.connection_id}:${entity.kind}`)) as "true")
        : null,
    send: (command) => send(command),
    acknowledged: () => ++epoch,
    publish: () => void (publishes += 1),
    record: async (command) => {
      if (recordFails) throw new Error("synthetic storage failure");
      recorded.push(command);
    },
    after(ms, run) {
      const timer = { at: now + ms, run, cancelled: false };
      timers.push(timer);
      return () => void (timer.cancelled = true);
    },
  });
  const input = (
    over: Partial<WorldCommandInput> & {
      connection?: string;
      room?: string;
    } = {},
  ): WorldCommandInput => ({
    id: over.id ?? `c-${Math.random().toString(36).slice(2)}`,
    entity: {
      kind: "room",
      connection_id: over.connection ?? "alpha",
      generation: over.entity?.generation ?? 1,
      room_id: over.room ?? "w1",
    },
    field: "name",
    expected: over.expected ?? "Old",
    value: over.value ?? "New",
  });
  /** An admitted read of a host at an epoch, with the runtime's rooms. */
  const read = (id: string, at: number, generation = 1) =>
    commands.admittedRead({
      connectionId: id,
      generation,
      epoch: at,
      panes: [{ tab_id: "t1" }],
      rooms: rooms.get(id) ?? [],
      tabs: [],
    });
  return {
    commands,
    rooms,
    pins,
    sent,
    recorded,
    input,
    read,
    epoch: () => epoch,
    publishes: () => publishes,
    setSend: (next: typeof send) => void (send = next),
    failRecords: () => void (recordFails = true),
    advance(ms: number) {
      now += ms;
      for (const timer of timers)
        if (!timer.cancelled && timer.at <= now) {
          timer.cancelled = true;
          timer.run();
        }
    },
  };
}

describe("World commands", () => {
  test("settles only with a read that began after the acknowledgement", async () => {
    const h = harness();
    const answer = await h.commands.submit(h.input({ id: "one" }));
    expect(answer.state).toBe("sent");
    expect(h.sent.map((c) => c.entity.connection_id)).toEqual(["alpha"]);
    // A read from before the acknowledgement saw the old name: no outcome.
    expect(h.read("alpha", h.epoch() - 1)).toBe(false);
    expect(h.commands.published()[0]?.state).toBe("sent");
    h.rooms.set("alpha", [{ workspace_id: "w1", label: "New" }]);
    expect(h.read("alpha", h.epoch())).toBe(true);
    expect(h.commands.published()[0]).toMatchObject({
      id: "one",
      state: "observed",
      observed: "New",
    });
    // Recorded when accepted (before sending), then with its outcome.
    expect(h.recorded.map((c) => [c.id, c.state, c.observed])).toEqual([
      ["one", "accepted", undefined],
      ["one", "observed", "New"],
    ]);
  });

  test("a World-owned store settles as stored", async () => {
    const h = harness();
    await h.commands.submit(
      h.input({ id: "core", connection: "core-a", room: "hc:w1" }),
    );
    h.rooms.set("core-a", [{ workspace_id: "hc:w1", label: "New" }]);
    h.read("core-a", h.epoch());
    expect(h.commands.published()[0]?.state).toBe("stored");
  });

  test("the outcome is delivered when the final value is unchanged", async () => {
    const h = harness();
    // The runtime acknowledged but kept the old name (or another writer
    // put it back): the outcome still arrives, saying what World sees.
    await h.commands.submit(h.input({ id: "same" }));
    expect(h.read("alpha", h.epoch())).toBe(true);
    expect(h.commands.published()[0]).toMatchObject({
      state: "observed",
      observed: "Old",
      detail: "The room shows another name.",
    });
    // That outcome is recorded too, not only a successful one.
    expect(h.recorded.at(-1)).toMatchObject({
      id: "same",
      expected: "Old",
      value: "New",
      state: "observed",
      observed: "Old",
    });
  });

  test("every outcome of an accepted command is recorded; none is sent unrecorded", async () => {
    const h = harness();
    h.setSend(async () => {
      throw new WorldCommandRefused("synthetic runtime refusal");
    });
    await h.commands.submit(h.input({ id: "refused" }));
    h.setSend(async () => undefined);
    await h.commands.submit(h.input({ id: "silent" }));
    h.advance(WORLD_COMMAND_LIMITS.settleMs);
    expect(h.recorded.map((c) => [c.id, c.state])).toEqual([
      ["refused", "accepted"],
      ["refused", "refused"],
      ["silent", "accepted"],
      ["silent", "uncertain"],
    ]);
    // A command World cannot record is refused before it is sent.
    h.failRecords();
    let sent = 0;
    h.setSend(async () => void (sent += 1));
    await expect(
      h.commands.submit(h.input({ id: "unrecorded" })),
    ).rejects.toThrow(WorldCommandRefused);
    expect(sent).toBe(0);
    expect(h.commands.published().map((c) => c.id)).not.toContain("unrecorded");
  });

  test("after a restart, a recorded command that never settled is settled as uncertain", async () => {
    const before = harness();
    await before.commands.submit(before.input({ id: "lost" }));
    const accepted = before.recorded[0]!;
    const after = harness();
    after.commands.recover([
      accepted,
      { ...accepted, id: "done", state: "observed", observed: "New" },
    ]);
    expect(after.commands.published()).toEqual([
      expect.objectContaining({
        id: "lost",
        state: "uncertain",
        detail: "World restarted before it saw the result.",
      }),
    ]);
    expect(after.recorded.map((c) => [c.id, c.state])).toEqual([
      ["lost", "uncertain"],
    ]);
  });

  test("compare-and-set refuses a stale expected value, against the newest in flight", async () => {
    const h = harness();
    await expect(
      h.commands.submit(h.input({ expected: "Something else" })),
    ).rejects.toThrow(WorldCommandRefused);
    expect(h.sent).toEqual([]);
    await h.commands.submit(h.input({ id: "a", value: "Second" }));
    // The browser that saw the pending name may follow it; the old one may not.
    await expect(
      h.commands.submit(h.input({ id: "b", expected: "Old", value: "Third" })),
    ).rejects.toThrow("changed since you looked");
    await h.commands.submit(
      h.input({ id: "c", expected: "Second", value: "Third" }),
    );
    expect(h.sent.map((c) => c.value)).toEqual(["Second", "Third"]);
  });

  test("a duplicate id answers with the same command and sends once", async () => {
    const h = harness();
    const first = await h.commands.submit(h.input({ id: "dup" }));
    const again = await h.commands.submit(h.input({ id: "dup" }));
    expect(again).toEqual(first);
    expect(h.sent).toHaveLength(1);
  });

  test("refusals: unknown host, other generation, missing room, runtime refusal", async () => {
    const h = harness();
    await expect(
      h.commands.submit(h.input({ connection: "nobody" })),
    ).rejects.toThrow("does not manage");
    await expect(
      h.commands.submit(h.input({ entity: { generation: 2 } as never })),
    ).rejects.toThrow("reconnected");
    await expect(h.commands.submit(h.input({ room: "gone" }))).rejects.toThrow(
      "no longer exists",
    );
    h.setSend(async () => {
      throw new WorldCommandRefused("Synthetic refusal");
    });
    const refused = await h.commands.submit(h.input({ id: "r" }));
    expect(refused).toMatchObject({
      state: "refused",
      detail: "Synthetic refusal",
    });
    expect(h.publishes()).toBe(1);
  });

  test("a send error is settled by the read that follows, as failed or applied", async () => {
    const h = harness();
    h.setSend(async () => {
      throw new Error("Synthetic timeout");
    });
    await h.commands.submit(h.input({ id: "lost" }));
    h.read("alpha", h.epoch());
    expect(h.commands.published()[0]).toMatchObject({
      state: "failed",
      detail: "Synthetic timeout",
    });
    // The change did land despite the error: World says so.
    const later = harness();
    later.setSend(async () => {
      throw new Error("Synthetic timeout");
    });
    await later.commands.submit(later.input({ id: "landed" }));
    later.rooms.set("alpha", [{ workspace_id: "w1", label: "New" }]);
    later.read("alpha", later.epoch());
    expect(later.commands.published()[0]?.state).toBe("observed");
  });

  test("recovery: a reconnect or silence settles as uncertain", async () => {
    const h = harness();
    await h.commands.submit(h.input({ id: "gen" }));
    expect(h.read("alpha", h.epoch() + 5, 2)).toBe(true);
    expect(h.commands.published()[0]).toMatchObject({ state: "uncertain" });
    await h.commands.submit(h.input({ id: "quiet", expected: "Old" }));
    h.advance(WORLD_COMMAND_LIMITS.settleMs);
    expect(h.commands.published().find((c) => c.id === "quiet")?.state).toBe(
      "uncertain",
    );
  });

  test("settled outcomes leave after a while; the published list is bounded", async () => {
    const h = harness();
    await h.commands.submit(h.input({ id: "old" }));
    h.read("alpha", h.epoch());
    h.advance(WORLD_COMMAND_LIMITS.settledMs);
    expect(h.commands.published()).toEqual([]);
    const rooms: Room[] = [];
    for (let i = 0; i <= WORLD_COMMAND_LIMITS.published; i += 1)
      rooms.push({ workspace_id: `r${i}`, label: "Old" });
    h.rooms.set("alpha", rooms);
    for (let i = 0; i < WORLD_COMMAND_LIMITS.published; i += 1)
      await h.commands.submit(h.input({ id: `n${i}`, room: `r${i}` }));
    await expect(
      h.commands.submit(
        h.input({ id: "over", room: `r${WORLD_COMMAND_LIMITS.published}` }),
      ),
    ).rejects.toThrow("too many changes");
    expect(h.commands.published()).toHaveLength(WORLD_COMMAND_LIMITS.published);
  });

  test("a pin: World's own settles as stored, a core tab's by the next admitted read", async () => {
    const h = harness();
    const pin = (
      connection: string,
      id: string,
      expected = "false",
      value = "true",
    ) =>
      ({
        id,
        entity: {
          kind: "tab",
          connection_id: connection,
          generation: 1,
          tab_id: "t1",
        },
        field: "pinned",
        expected,
        value,
      }) as WorldCommandInput;
    h.setSend(async (command) => {
      if (command.entity.connection_id !== "alpha") return;
      h.pins.add("alpha:tab");
      return "stored";
    });
    expect((await h.commands.submit(pin("alpha", "herdr"))).state).toBe(
      "stored",
    );
    h.setSend(async () => undefined);
    expect((await h.commands.submit(pin("core-a", "core"))).state).toBe("sent");
    // A read from before the acknowledgement settles nothing.
    h.read("core-a", h.epoch() - 1);
    expect(h.commands.published().find((c) => c.id === "core")?.state).toBe(
      "sent",
    );
    // A name change in flight never blocks a pin, nor a pin a name.
    expect(
      (
        await h.commands.submit(
          h.input({ connection: "core-a", room: "hc:w1" }),
        )
      ).state,
    ).toBe("sent");
    // The pin compares with the newest pin in flight.
    await expect(h.commands.submit(pin("core-a", "again"))).rejects.toThrow(
      "pin changed since you looked",
    );
    h.pins.add("core-a:tab");
    h.read("core-a", h.epoch());
    expect(h.commands.published().find((c) => c.id === "core")).toMatchObject({
      state: "observed",
      observed: "true",
    });
    // Pinned since: a stale "unpinned" is refused. A label the read shows
    // unmoved settles with what World observed, as a rename does.
    await expect(h.commands.submit(pin("core-a", "stale"))).rejects.toThrow(
      "pin changed since you looked",
    );
    await h.commands.submit(pin("core-a", "unpin", "true", "false"));
    h.read("core-a", h.epoch());
    expect(h.commands.published().find((c) => c.id === "unpin")).toMatchObject({
      state: "observed",
      observed: "true",
      detail: "The tab's pin did not change.",
    });
  });

  test("a pin of a tab World cannot see is refused before anything is sent", async () => {
    const h = harness();
    const pin = (connection: string, tab: string) =>
      ({
        id: `${connection}-${tab}`,
        entity: {
          kind: "tab",
          connection_id: connection,
          generation: 1,
          tab_id: tab,
        },
        field: "pinned",
        expected: "false",
        value: "true",
      }) as WorldCommandInput;
    await expect(h.commands.submit(pin("alpha", "missing"))).rejects.toThrow(
      "no longer exists",
    );
    await expect(h.commands.submit(pin("other", "t1"))).rejects.toThrow(
      "does not manage",
    );
    expect(h.sent).toEqual([]);
    expect(() =>
      parseWorldCommand({
        id: "p",
        entity: {
          kind: "agent",
          connection_id: "alpha",
          generation: 1,
          agent_id: "a",
        },
        field: "pinned",
        expected: "false",
        value: "true",
      }),
    ).toThrow("invalid World pin command");
    expect(() =>
      parseWorldCommand({
        id: "p",
        entity: {
          kind: "tab",
          connection_id: "alpha",
          generation: 1,
          tab_id: "t",
        },
        field: "pinned",
        expected: "no",
        value: "true",
      }),
    ).toThrow("invalid World pin command");
  });

  test("parse refuses malformed and empty requests", () => {
    expect(() => parseWorldCommand({})).toThrow("invalid World command");
    const base = {
      id: "p",
      entity: {
        kind: "room",
        connection_id: "alpha",
        generation: 1,
        room_id: "w1",
      },
      field: "name",
      expected: "Old",
    };
    expect(() => parseWorldCommand({ ...base, value: "   " })).toThrow(
      "needs a name",
    );
    expect(() =>
      parseWorldCommand({
        ...base,
        value: "x".repeat(WORLD_COMMAND_LIMITS.value + 1),
      }),
    ).toThrow("at most");
    expect(parseWorldCommand({ ...base, value: "  Spaced  " }).value).toBe(
      "Spaced",
    );
  });

  test("parse takes an agent's identity choices only as World offers them (world-agent-identity 9.1)", () => {
    const agent = {
      kind: "agent",
      connection_id: "alpha",
      generation: 1,
      agent_id: "a-new",
    };
    const tab = { ...agent, kind: "tab", tab_id: "t1" };
    const parse = (input: Record<string, unknown>) => () =>
      parseWorldCommand({ id: "i", entity: agent, ...input });
    expect(
      parse({ field: "same_as", expected: "a-old", value: "a-old" })(),
    ).toMatchObject({ field: "same_as", value: "a-old" });
    expect(
      parse({ field: "ended", expected: "false", value: "true" })(),
    ).toMatchObject({ field: "ended", value: "true" });
    // Another agent than the one offered, no offer, or a revived agent.
    for (const input of [
      { field: "same_as", expected: "a-old", value: "a-other" },
      { field: "same_as", expected: "", value: "" },
      { field: "ended", expected: "true", value: "false" },
      { entity: tab, field: "ended", expected: "false", value: "true" },
    ])
      expect(parse(input)).toThrow("invalid World agent command");
  });
});

/** Desk and agent-pane moves (world-one-object 9.1) on one Herdr host. */
function placements(
  send: (command: WorldCommandInput) => Promise<void | PlacementSent>,
  runtime: "herdr" | "herdr-core" = "herdr",
) {
  let epoch = 0;
  let publishes = 0;
  const recorded: PublishedCommand[] = [];
  /** Where each desk and pane is now: tab → room, pane → tab. */
  const places = new Map([
    ["tab:t1", "w1"],
    ["pane:p1", "t1"],
  ]);
  const commands = new WorldCommands({
    now: () => 1_000,
    runtime: (id) => (id === "alpha" ? runtime : null),
    rooms: () => [],
    placed: (entity) =>
      places.get(
        entity.kind === "tab"
          ? `tab:${entity.tab_id}`
          : `pane:${entity.pane_id}`,
      ),
    send,
    acknowledged: () => ++epoch,
    publish: () => void (publishes += 1),
    record: async (command) => void recorded.push(command),
    after: () => () => {},
  });
  const desk = (over: Partial<WorldCommandInput> = {}): WorldCommandInput => ({
    id: "move-desk",
    entity: {
      kind: "tab",
      connection_id: "alpha",
      generation: 1,
      tab_id: "t1",
    },
    field: "placement",
    expected: "w1",
    value: "w2",
    options: { allow_close_room: true },
    ...over,
  });
  return {
    commands,
    recorded,
    desk,
    epoch: () => epoch,
    publishes: () => publishes,
    read: (tabs: Record<string, unknown>[], panes: Record<string, unknown>[]) =>
      commands.admittedRead({
        connectionId: "alpha",
        generation: 1,
        epoch,
        rooms: [],
        tabs,
        panes,
      }),
  };
}

describe("World moves", () => {
  test("a move is parsed with its options, on a tab or an agent pane only", () => {
    const pane = {
      id: "m",
      entity: {
        kind: "pane",
        connection_id: "alpha",
        generation: 1,
        pane_id: "p1",
      },
      field: "placement",
      expected: "t1",
      value: "t2",
      options: { allow_close_room: true, inherited_color: true, extra: 1 },
    };
    // A pane's colour never follows it: only a desk keeps inherited_color.
    expect(parseWorldCommand(pane).options).toEqual({ allow_close_room: true });
    expect(
      parseWorldCommand({
        ...pane,
        entity: { ...pane.entity, kind: "tab", tab_id: "t1" },
      }).options,
    ).toEqual({ allow_close_room: true, inherited_color: true });
    expect(() => parseWorldCommand({ ...pane, field: "name" })).toThrow(
      "invalid World command",
    );
    expect(() =>
      parseWorldCommand({
        ...pane,
        entity: {
          kind: "room",
          connection_id: "alpha",
          generation: 1,
          room_id: "w1",
        },
      }),
    ).toThrow("invalid World placement command");
  });

  test("is recorded and published before its first step, and settles where the moved desk is read", async () => {
    let seen: { recorded: number; publishes: number } | undefined;
    const h = placements(async () => {
      seen = { recorded: h.recorded.length, publishes: h.publishes() };
      // The runtime gave the moved desk a new tab ID.
      return { result: { status: "moved", tab_id: "t9" }, observe: "t9" };
    });
    const answer = await h.commands.submit(h.desk());
    expect(seen).toEqual({ recorded: 1, publishes: 1 });
    expect(h.recorded[0]).toMatchObject({ state: "accepted", value: "w2" });
    expect(answer).toMatchObject({
      state: "sent",
      result: { status: "moved", tab_id: "t9" },
    });
    // World's observation of the old tab ID is not where the desk went.
    expect(h.read([{ tab_id: "t9", workspace_id: "w2" }], [])).toBe(true);
    const [settled] = h.commands.published();
    expect(settled).toMatchObject({ state: "observed", observed: "w2" });
    expect(settled).not.toHaveProperty("observe");
  });

  test("compares the place the view showed, and refuses a move that changed since", async () => {
    const h = placements(async () => ({ result: {}, observe: "t1" }));
    await expect(h.commands.submit(h.desk({ expected: "w3" }))).rejects.toThrow(
      "The tab's place changed since you looked",
    );
    expect(h.recorded).toEqual([]);
  });

  test("a runtime's refusal and a failed move publish its own report", async () => {
    const refusal = {
      status: "refused",
      reason: "room_would_close",
      message: "That closes the room.",
    };
    const refused = placements(async () => {
      throw new WorldCommandRefused(refusal.message, refusal);
    });
    expect(await refused.commands.submit(refused.desk())).toMatchObject({
      state: "refused",
      detail: refusal.message,
      result: refusal,
    });
    const report = {
      status: "failed",
      message: "The host refused the move.",
      rolled_back: true,
    };
    const failed = placements(async () => ({
      result: report,
      observe: "t1",
      failed: report.message,
    }));
    expect(await failed.commands.submit(failed.desk())).toMatchObject({
      state: "sent",
    });
    // Rolled back: the read sees the desk where it started.
    failed.read([{ tab_id: "t1", workspace_id: "w1" }], []);
    expect(failed.commands.published()[0]).toMatchObject({
      state: "failed",
      observed: "w1",
      detail: report.message,
      result: report,
    });
  });

  test("an agent pane settles on the tab its moved pane is read in", async () => {
    const h = placements(async () => ({
      result: { status: "moved" },
      observe: "p7",
    }));
    await h.commands.submit({
      id: "move-agent",
      entity: {
        kind: "pane",
        connection_id: "alpha",
        generation: 1,
        pane_id: "p1",
      },
      field: "placement",
      expected: "t1",
      value: "t2",
    });
    h.read([], [{ pane_id: "p7", tab_id: "t2" }]);
    expect(h.commands.published()[0]).toMatchObject({
      state: "observed",
      observed: "t2",
    });
  });
});

/** Room and desk order (world-one-object 9.2) on one Herdr host. */
function orders(send: (command: WorldCommandInput) => Promise<void>) {
  let epoch = 0;
  const recorded: PublishedCommand[] = [];
  /** World's published order: the host's rooms, room w1's desks. */
  const published = { rooms: ["w1", "w2"], desks: ["t1", "t2", "t3"] };
  const commands = new WorldCommands({
    now: () => 1_000,
    runtime: (id) => (id === "alpha" ? "herdr" : null),
    rooms: () => [],
    ordered: (entity) =>
      JSON.stringify(
        entity.kind === "host" ? published.rooms : published.desks,
      ),
    send,
    acknowledged: () => ++epoch,
    publish: () => {},
    record: async (command) => void recorded.push(command),
    after: () => () => {},
  });
  const host = { kind: "host", connection_id: "alpha", generation: 1 } as const;
  return {
    commands,
    recorded,
    host,
    rooms: (value: string[], expected = published.rooms) => ({
      id: "order-rooms",
      entity: host,
      field: "order" as const,
      expected: JSON.stringify(expected),
      value: JSON.stringify(value),
    }),
    read: (rooms: string[]) =>
      commands.admittedRead({
        connectionId: "alpha",
        generation: 1,
        epoch,
        rooms: rooms.map((workspace_id, index) => ({
          workspace_id,
          number: index + 1,
        })),
        tabs: [],
        panes: [],
      }),
  };
}

describe("World orders", () => {
  const entity = { kind: "host", connection_id: "alpha", generation: 1 };
  const order = {
    id: "o",
    entity,
    field: "order",
    expected: '["w1","w2"]',
    value: '["w2","w1"]',
  };

  test("an order is a whole order of the same rooms or desks, on a host or room only", () => {
    expect(
      parseWorldCommand({ ...order, options: { spots_follow: true, x: 1 } }),
    ).toEqual({ ...order, options: { spots_follow: true } } as never);
    // A room's desks: spots never follow.
    const room = { ...entity, kind: "room", room_id: "w1" };
    expect(
      parseWorldCommand({
        ...order,
        entity: room,
        options: { spots_follow: true },
      }),
    ).toEqual({ ...order, entity: room } as never);
    for (const bad of [
      { value: '["w2","w3"]' },
      { value: '["w2","w2"]' },
      { expected: "w1" },
      { entity: { ...entity, kind: "tab", tab_id: "t1" } },
    ])
      expect(() => parseWorldCommand({ ...order, ...bad })).toThrow(
        "invalid World order command",
      );
    expect(() =>
      parseWorldCommand({
        ...order,
        value: JSON.stringify(
          Array.from({ length: 300 }, (_, n) => `w${n}`.padEnd(200, "x")),
        ),
      }),
    ).toThrow("invalid World");
  });

  test("compares the order the view showed, and settles on the read that shows the new one", async () => {
    const sent: WorldCommandInput[] = [];
    const h = orders(async (command) => void sent.push(command));
    await expect(
      h.commands.submit(h.rooms(["w2", "w1"], ["w2", "w1"])),
    ).rejects.toThrow("The host's order changed since you looked");
    expect(h.recorded).toEqual([]);
    expect(await h.commands.submit(h.rooms(["w2", "w1"]))).toMatchObject({
      state: "sent",
    });
    expect(sent).toHaveLength(1);
    // The first read after Herdr took the moves settles it with its order.
    expect(h.read(["w2", "w1"])).toBe(true);
    expect(h.commands.published()[0]).toMatchObject({
      state: "observed",
      observed: '["w2","w1"]',
      value: '["w2","w1"]',
    });
  });

  test("a read showing another order settles it as not applied", async () => {
    const h = orders(async () => {});
    await h.commands.submit(h.rooms(["w2", "w1"]));
    h.read(["w1", "w2"]);
    expect(h.commands.published()[0]).toMatchObject({
      state: "observed",
      observed: '["w1","w2"]',
    });
  });

  test("the service's refusal is the command's outcome", async () => {
    const h = orders(async () => {
      throw new WorldCommandRefused(
        "The host's rooms changed since you looked; look again and retry.",
      );
    });
    expect(await h.commands.submit(h.rooms(["w2", "w1"]))).toMatchObject({
      state: "refused",
      detail:
        "The host's rooms changed since you looked; look again and retry.",
    });
  });
});

test("core desk placement is observed from its runtime document, never a World-store commit", async () => {
  const h = placements(
    async () => ({
      result: { status: "moved", tab_id: "new" },
      observe: "new",
    }),
    "herdr-core",
  );
  expect(await h.commands.submit(h.desk())).toMatchObject({ state: "sent" });
  expect(h.read([{ tab_id: "new", workspace_id: "w2" }], [])).toBeTrue();
  expect(h.commands.published()[0]).toMatchObject({
    state: "observed",
    observed: "w2",
  });
});
