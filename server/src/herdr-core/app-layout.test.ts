import { afterEach, describe, expect, test } from "bun:test";
import {
  CORE_APP_LAYOUT_LIMITS,
  CoreAppLayoutObserver,
  parseAppLayout,
} from "./app-layout";
import { coreWorld, until } from "./testing/core-world";

const block = (terminal: string) => ({
  type: "block",
  content: { terminal },
});

/** The app's own shape (herdr-app mirror.rs/layout.rs), with fields World ignores. */
const document = {
  spaces: [
    {
      id: "sp-api",
      name: "api",
      folder: "/srv/example/api",
      colour: "teal",
      tabs: [
        {
          id: "tb-1",
          name: "review",
          zoom: null,
          root: {
            type: "row",
            ratio: [0.5, 0.5],
            children: [
              block("t1"),
              {
                type: "stack",
                active: 1,
                children: [
                  block("t2"),
                  { type: "block", content: { mod: "files", props: {} } },
                  { type: "sheet", future: true, content: { terminal: "t9" } },
                ],
              },
            ],
            floating: [{ id: "f1", content: { terminal: "t3" }, rect: [] }],
          },
          floating: [{ pane: block("t4"), rect: { x: 0, y: 0 } }],
        },
        {
          id: "tb-2",
          name: "",
          root: {
            type: "column",
            children: [
              block("t5"),
              block("t5"),
              block("other-box/t2"),
              { type: "block", content: { tab: "tb-1", pane: "p" } },
              { type: "block", content: { agent: "a1" } },
            ],
          },
        },
      ],
    },
    { id: "sp-empty", name: "", folder: "", tabs: [] },
  ],
  extra: { kept: true },
};

describe("parseAppLayout", () => {
  test("reads nested, stacked and floating terminals; keeps the raw document", () => {
    const read = parseAppLayout(document, 7);
    expect(read.kind).toBe("present");
    if (read.kind !== "present") return;
    expect(read.layout.version).toBe(7);
    expect(read.layout.raw).toBe(document);
    expect(read.layout.spaces).toEqual([
      {
        id: "sp-api",
        name: "api",
        folder: "/srv/example/api",
        tabs: [
          {
            id: "tb-1",
            name: "review",
            // Blocks in order, then the node's floats, then the tab's.
            // An unknown node type is opaque: its terminal is not counted.
            terminals: ["t1", "t2", "t3", "t4"],
            linked: [],
          },
          {
            id: "tb-2",
            name: "",
            // Duplicates collapse; tab and agent views name no terminal.
            terminals: ["t5"],
            linked: ["other-box/t2"],
          },
        ],
      },
      { id: "sp-empty", name: "", folder: "", tabs: [] },
    ]);
  });

  test("null is absent; missing fields default as the app's serde does", () => {
    expect(parseAppLayout(null, 0)).toEqual({ kind: "absent", version: 0 });
    const read = parseAppLayout({ spaces: [{ tabs: [{}] }] }, 1);
    expect(read).toMatchObject({
      kind: "present",
      layout: {
        spaces: [
          { id: "", name: "", folder: "", tabs: [{ id: "", terminals: [] }] },
        ],
      },
    });
    expect(parseAppLayout({}, 1)).toMatchObject({
      kind: "present",
      layout: { spaces: [] },
    });
  });

  test("malformed known structure is invalid, never absent", () => {
    const invalid = (value: unknown, version: unknown = 1) =>
      parseAppLayout(value, version).kind;
    expect(invalid({ spaces: [] }, "1")).toBe("invalid");
    expect(invalid({ spaces: [] }, -1)).toBe("invalid");
    expect(invalid([])).toBe("invalid");
    expect(invalid(undefined)).toBe("invalid");
    expect(invalid({ spaces: {} })).toBe("invalid");
    expect(invalid({ spaces: [{ id: 3 }] })).toBe("invalid");
    expect(invalid({ spaces: [{ tabs: [{ name: 1 }] }] })).toBe("invalid");
    expect(invalid({ spaces: [{ tabs: [{ floating: {} }] }] })).toBe("invalid");
    expect(invalid({ spaces: [{ tabs: [{ floating: [null] }] }] })).toBe(
      "invalid",
    );
    expect(
      invalid({ spaces: [{ tabs: [{ root: { type: "row", children: 1 } }] }] }),
    ).toBe("invalid");
    expect(invalid({ spaces: [{ id: "a" }, { id: "a" }] })).toBe("invalid");
    // A tab ID names one tab, across spaces too.
    expect(
      invalid({
        spaces: [
          { id: "a", tabs: [{ id: "x" }] },
          { id: "b", tabs: [{ id: "x" }] },
        ],
      }),
    ).toBe("invalid");
  });

  test.each([
    { spaces: null },
    { spaces: [{ id: null }] },
    { spaces: [{ name: null }] },
    { spaces: [{ folder: null }] },
    { spaces: [{ tabs: null }] },
    { spaces: [{ tabs: [{ id: null }] }] },
    { spaces: [{ tabs: [{ name: null }] }] },
    { spaces: [{ tabs: [{ floating: null }] }] },
    { spaces: [{ tabs: [{ root: { type: "row", children: null } }] }] },
    { spaces: [{ tabs: [{ root: { type: "block", floating: null } }] }] },
  ])(
    "explicit null known fields cannot use omitted-field defaults: %j",
    (value) => {
      expect(parseAppLayout(value, 2)).toMatchObject({ kind: "invalid" });
    },
  );

  test("bounds size, depth and node count", () => {
    expect(
      parseAppLayout(
        { spaces: [], pad: "x".repeat(CORE_APP_LAYOUT_LIMITS.bytes) },
        1,
      ),
    ).toMatchObject({ kind: "invalid", reason: "too large" });
    let deep: unknown = block("t1");
    for (let i = 0; i <= CORE_APP_LAYOUT_LIMITS.depth + 1; i++)
      deep = { type: "row", children: [deep] };
    expect(
      parseAppLayout({ spaces: [{ tabs: [{ root: deep }] }] }, 1),
    ).toMatchObject({ kind: "invalid", reason: "layout nests too deeply" });
    const wide = {
      type: "row",
      children: Array.from(
        { length: CORE_APP_LAYOUT_LIMITS.nodes + 1 },
        // The smallest node, so the count bound is met before the byte bound.
        () => ({}),
      ),
    };
    expect(
      parseAppLayout({ spaces: [{ tabs: [{ root: wide }] }] }, 1),
    ).toMatchObject({ kind: "invalid", reason: "layout has too many nodes" });
  });
});

/** A controllable doc.get: each read waits for the test to answer it. */
function reads() {
  const pending: Array<{
    resolve(reply: { value: unknown; version: number }): void;
    reject(error: Error): void;
  }> = [];
  return {
    pending,
    read: () =>
      new Promise<{ value: unknown; version: number }>((resolve, reject) =>
        pending.push({ resolve, reject }),
      ),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const space = (id: string, name = id) => ({
  spaces: [{ id, name, tabs: [] }],
});

describe("CoreAppLayoutObserver", () => {
  test.each([
    "before reply",
    "at publication",
    "before finalization",
    "after finalization",
  ])("a doc event %s drains the new version", async (when) => {
    let count = 0;
    const seen: number[] = [];
    const observer = new CoreAppLayoutObserver({
      read: async () => {
        const version = ++count;
        return { value: space("s", `version ${version}`), version };
      },
      current: () => true,
      changed: () => {
        seen.push(observer.layout!.version);
        if (when === "at publication" && count === 1) observer.docEvent(2);
      },
    });
    const done = observer.refresh();
    if (when === "before reply") observer.docEvent(2);
    // The first read continuation is already queued; this cue runs after
    // publication/loop exit, before the running promise's finalizer.
    if (when === "before finalization")
      queueMicrotask(() => observer.docEvent(2));
    await done;
    if (when === "after finalization") {
      observer.docEvent(2);
      await settle();
    }
    expect(count).toBe(2);
    expect(observer.layout?.version).toBe(2);
    expect(seen).toEqual(when === "before reply" ? [2] : [1, 2]);
  });

  test.each(["retired", "replaced"])(
    "a finalization-window cue cannot reread a %s lease",
    async (fence) => {
      let count = 0;
      let current = true;
      const observer = new CoreAppLayoutObserver({
        read: async () => ({ value: space("s"), version: ++count }),
        current: () => current,
        changed: () => {},
      });
      const done = observer.refresh();
      queueMicrotask(() => {
        observer.docEvent(2);
        if (fence === "retired") observer.retire();
        else current = false;
      });
      await done;
      expect(count).toBe(1);
      expect(observer.layout?.version).toBe(1);
    },
  );

  test("all 24 cue/reply/retire/replacement orders fence the outstanding read", async () => {
    const permutations = (steps: string[]): string[][] =>
      steps.length === 0
        ? [[]]
        : steps.flatMap((step, index) =>
            permutations(steps.filter((_, other) => other !== index)).map(
              (rest) => [step, ...rest],
            ),
          );
    const schedules = permutations(["cue", "reply", "retire", "replace"]);
    expect(schedules).toHaveLength(24);
    for (const schedule of schedules) {
      const io = reads();
      const changes: string[] = [];
      let current = true;
      const observer = new CoreAppLayoutObserver({
        read: io.read,
        current: () => current,
        changed: () =>
          changes.push(observer.layout?.spaces[0]?.name ?? observer.state.kind),
      });
      const done = observer.refresh();
      for (const step of schedule) {
        if (step === "cue") observer.docEvent(2);
        if (step === "retire") observer.retire();
        if (step === "replace") current = false;
        if (step === "reply")
          io.pending[0]!.resolve({ value: space("s", "old"), version: 1 });
        await settle();
      }
      // Any coalesced read finishes only after retirement/replacement here.
      io.pending[1]?.resolve({ value: space("s", "new"), version: 2 });
      await done;
      await settle();
      expect({ schedule, changes }).toEqual({
        schedule,
        changes: schedule[0] === "reply" ? ["old"] : [],
      });
    }
  });

  test("a read overtaken by a newer cue never publishes; the newer read does", async () => {
    const io = reads();
    const changes: string[] = [];
    const observer = new CoreAppLayoutObserver({
      read: io.read,
      current: () => true,
      changed: () =>
        changes.push(observer.layout?.spaces[0]?.name ?? observer.state.kind),
    });
    const done = observer.refresh();
    observer.docEvent(2); // arrives while the first read is out
    io.pending[0]!.resolve({ value: space("s", "old"), version: 1 });
    await settle();
    expect(changes).toEqual([]);
    expect(io.pending).toHaveLength(2);
    io.pending[1]!.resolve({ value: space("s", "new"), version: 2 });
    await done;
    expect(changes).toEqual(["new"]);
    expect(observer.state).toMatchObject({ kind: "present" });
  });

  test("a doc event for a version already held reads nothing", async () => {
    const io = reads();
    const observer = new CoreAppLayoutObserver({
      read: io.read,
      current: () => true,
      changed: () => {},
    });
    const done = observer.refresh();
    io.pending[0]!.resolve({ value: space("s"), version: 4 });
    await done;
    observer.docEvent(4);
    observer.docEvent(3);
    expect(io.pending).toHaveLength(1);
    observer.docEvent(5);
    expect(io.pending).toHaveLength(2);
  });

  test("a retired or replaced connection never publishes its reply", async () => {
    const io = reads();
    let current = true;
    let changed = 0;
    const observer = new CoreAppLayoutObserver({
      read: io.read,
      current: () => current,
      changed: () => changed++,
    });
    const first = observer.refresh();
    current = false; // a newer generation took over
    io.pending[0]!.resolve({ value: space("s"), version: 1 });
    await first;
    expect(changed).toBe(0);
    expect(observer.state).toEqual({ kind: "pending" });
    current = true;
    const second = observer.refresh();
    observer.retire();
    io.pending[1]!.resolve({ value: space("s"), version: 1 });
    await second;
    expect(changed).toBe(0);
    await observer.refresh();
    expect(io.pending).toHaveLength(2);
  });

  test("unavailable and invalid keep the last good layout, distinct from absent", async () => {
    const io = reads();
    const observer = new CoreAppLayoutObserver({
      read: io.read,
      current: () => true,
      changed: () => {},
    });
    let done = observer.refresh();
    io.pending[0]!.resolve({ value: space("s", "api"), version: 1 });
    await done;
    done = observer.refresh();
    io.pending[1]!.reject(new Error("timed out"));
    await done;
    expect(observer.state).toMatchObject({
      kind: "unavailable",
      reason: expect.stringContaining("timed out"),
    });
    expect(observer.layout?.spaces[0]?.name).toBe("api");
    done = observer.refresh();
    io.pending[2]!.resolve({ value: { spaces: "bad" }, version: 2 });
    await done;
    expect(observer.state).toMatchObject({
      kind: "unavailable",
      reason: expect.stringContaining("invalid"),
    });
    expect(observer.layout?.spaces[0]?.name).toBe("api");
    done = observer.refresh();
    io.pending[3]!.resolve({ value: { spaces: null }, version: 3 });
    await done;
    expect(observer.state).toMatchObject({ kind: "unavailable" });
    expect(observer.layout?.spaces[0]?.name).toBe("api");
    done = observer.refresh();
    io.pending[4]!.resolve({ value: null, version: 0 });
    await done;
    expect(observer.state).toEqual({ kind: "absent", version: 0 });
    expect(observer.layout).toBeNull();
  });
});

describe("a core connection reads Herdr's shared layout", () => {
  type World = Awaited<ReturnType<typeof coreWorld>>;
  const worlds: World[] = [];
  afterEach(async () => {
    for (const w of worlds.splice(0)) await w.dispose();
  });
  async function world(options?: Parameters<typeof coreWorld>[0]) {
    const w = await coreWorld(options);
    worlds.push(w);
    return w;
  }
  const docReads = (w: World) =>
    w.fake.calls.filter((c) => c.method === "doc.get").length;
  const versionOf = (w: World) => w.lease().runtime.appLayout.layout?.version;
  const named = (name: string) => ({
    spaces: [{ id: "s1", name, tabs: [] }],
  });
  const roomNames = async (w: World) =>
    (await w.rows()).workspaces.map((r) => r.label);

  test("at the start, after a local doc event, and never for another machine's or document's", async () => {
    const w = await world();
    w.fake.setDocument("herdr-app", named("web"));
    await w.connect();
    await until(() => versionOf(w) === 1);
    expect(await roomNames(w)).toEqual(["web"]);
    const reads = docReads(w);
    // A linked machine's layout and other documents are not this core's.
    w.fake.emitDoc("herdr-app", 9, "laptop");
    w.fake.setDocument("notes", { text: "x" });
    await w.synchronize();
    expect(docReads(w)).toBe(reads);
    // The Herdr app renames the space: World follows on the same connection.
    const generation = w.lease().generation;
    w.fake.setDocument("herdr-app", named("web app"));
    await until(() => versionOf(w) === 2);
    expect(await roomNames(w)).toEqual(["web app"]);
    expect(w.lease().generation).toBe(generation);
  });

  test("a recovery cut reads again: a save whose event was lost still arrives", async () => {
    const w = await world();
    w.fake.setDocument("herdr-app", named("web"));
    await w.connect();
    await until(() => versionOf(w) === 1);
    w.fake.setDocumentQuietly("herdr-app", named("site"));
    w.fake.cutNow();
    await until(() => versionOf(w) === 2);
    expect(await roomNames(w)).toEqual(["site"]);
  });

  test("a reply a newer save overtook never shows", async () => {
    const w = await world();
    w.fake.setDocument("herdr-app", named("one"));
    await w.connect();
    await until(() => versionOf(w) === 1);
    const release = w.fake.holdDocReads();
    w.fake.setDocument("herdr-app", named("two"));
    await until(() => docReads(w) === 2);
    w.fake.setDocument("herdr-app", named("three"));
    await w.synchronize();
    const seen = new Set<number | undefined>();
    release();
    await until(() => {
      seen.add(versionOf(w));
      return versionOf(w) === 3;
    });
    expect(seen.has(2)).toBe(false);
    expect(await roomNames(w)).toEqual(["three"]);
  });

  test("a reconnect reads afresh on the new generation", async () => {
    const w = await world();
    w.fake.setDocument("herdr-app", named("web"));
    await w.connect();
    await until(() => versionOf(w) === 1);
    const old = w.lease();
    await w.service.disconnect("box");
    w.fake.setDocumentQuietly("herdr-app", named("moved"));
    await w.service.connect("box");
    await until(() =>
      Boolean(w.core.manager.readyRuntimeLease("box")?.isCurrent()),
    );
    expect(w.lease().generation).not.toBe(old.generation);
    await until(() => versionOf(w) === 2);
    expect(await roomNames(w)).toEqual(["moved"]);
    // The retired runtime's observer never publishes again.
    expect(old.runtime.appLayout.layout?.version).toBe(1);
  });

  test("a core without doc.get leaves the layout unavailable, not absent", async () => {
    const w = await world();
    w.fake.withoutMethods.add("doc.get");
    w.fake.setDocument("herdr-app", named("web"));
    w.fake.create({ cwd: "/srv/example/web" });
    await w.connect();
    await until(() => w.lease().runtime.appLayout.state.kind !== "pending");
    expect(w.lease().runtime.appLayout.state).toMatchObject({
      kind: "unavailable",
      reason: expect.stringContaining("doc.get"),
    });
    expect(docReads(w)).toBe(0);
    await w.synchronize();
    // Its terminals still show, grouped by folder.
    expect(await roomNames(w)).toEqual(["web"]);
  });
});
