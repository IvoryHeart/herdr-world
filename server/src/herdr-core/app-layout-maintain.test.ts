import { afterEach, expect, test } from "bun:test";
import { AppDocument, type Raw } from "./app-layout-edit";
import { maintainCoreAppLayout } from "./app-layout-maintain";
import { coreWorld, until } from "./testing/core-world";
import { fakeCoreAddress } from "./testing/fake-address";
import { memoryCoreTopologyPort } from "../storage/core-topology";

type World = Awaited<ReturnType<typeof coreWorld>>;
const worlds: World[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});

const WRITES = new Set(["doc.set", "terminal.label", "terminal.keep"]);
/** Everything World sent that changes core: the document, labels or keep. */
const writes = (w: World) => w.fake.calls.filter((c) => WRITES.has(c.method));
const target = (call: { params: unknown }) =>
  (call.params as { terminal?: string }).terminal;
const doc = (w: World) =>
  w.fake.document("herdr-app") as { value: Raw | null; version: number };
const block = (terminal: string) => ({
  id: `pane-${terminal}`,
  type: "block",
  content: { terminal },
});
const tab = (id: string, name: string, terminal: string | null) => ({
  id,
  name,
  root: terminal ? block(terminal) : null,
});
const holds = (w: World, address: string) =>
  JSON.stringify(doc(w).value ?? {}).includes(`"terminal":"${address}"`);

/**
 * Waits until World's upkeep for the change just made has run: it starts with
 * a document read after `mark`, and the serialized layout queue then drains.
 */
async function upkeepRan(w: World, mark: number) {
  await until(() =>
    w.fake.calls.slice(mark).some((c) => c.method === "doc.get"),
  );
  await maintainCoreAppLayout(w.lease(), []);
}

async function connected(
  w: World,
  options: { document?: Raw } = {},
): Promise<void> {
  if (options.document) w.fake.setDocument("herdr-app", options.document);
  await w.connect();
  await w.synchronize();
  await w.lease().runtime.appLayout.refresh();
}

test("connecting World to a real core with no owner action writes nothing to it", async () => {
  const topology = memoryCoreTopologyPort([
    {
      core_id: "quiet-core",
      revision: 0,
      rooms: [
        {
          id: "r1",
          label: "Legacy",
          tabs: [{ id: "b1", label: "Builder", terminals: ["t2"] }],
        },
      ],
    },
  ]);
  const w = await coreWorld({ coreId: "quiet-core", topology });
  worlds.push(w);
  const crew = w.fake.create({
    labels: { "herdr.space": "crew", "herdr.tab": "crew-1" },
  });
  const legacy = w.fake.create({ cwd: "/srv/example/legacy" });
  // World's saved legacy room holds the second terminal.
  expect(legacy).toBe("t2");
  await connected(w);
  // Reads, refreshes and other events are not owner actions.
  w.fake.status(crew, "working");
  w.fake.label(legacy, { "example.note": "seen" });
  await w.synchronize();
  await w.lease().runtime.appLayout.refresh();
  expect(w.lease().runtime.appLayout.state.kind).toBe("absent");
  expect(doc(w)).toEqual({ value: null, version: 0 });
  expect(writes(w)).toEqual([]);
  // Positive control: a labelled terminal core adds afterwards is the one
  // thing World places, so the earlier silence was not an idle observer.
  const added = w.fake.create({
    labels: { "herdr.space": "other", "herdr.tab": "other-1" },
  });
  await until(() => holds(w, added));
  expect(holds(w, crew)).toBe(false);
  expect(holds(w, legacy)).toBe(false);
  expect(
    new Set(
      writes(w)
        .filter((c) => c.method !== "doc.set")
        .map(target),
    ),
  ).toEqual(new Set([added]));
  expect(w.fake.terminal(crew)!.labels).toEqual({
    "herdr.space": "crew",
    "herdr.tab": "crew-1",
  });
  expect(w.fake.terminal(legacy)!.labels).toEqual({
    "example.note": "seen",
  });
});

test("a core with an existing app-owned layout gets no document write and no label write", async () => {
  const w = await coreWorld({ coreId: "app-owned-core" });
  worlds.push(w);
  const placed = w.fake.create({
    // Stale labels and the app's own caption: the document wins.
    labels: { "herdr.space": "crew", "herdr.tab": "crew-9", where: "Mine / A" },
  });
  const other = w.fake.create({ cwd: "/srv/example/web" });
  const spare = w.fake.create({ cwd: "/srv/example/tmp" });
  const document = {
    future: { kept: true },
    spaces: [
      {
        id: "mine",
        name: "Mine",
        tabs: [tab("a", "A", placed), tab("b", "", other)],
      },
    ],
  };
  await connected(w, { document });
  const version = doc(w).version;
  // The owner's explicit publish finds nothing missing.
  await w.core.importLayout("box");
  // Core removes a terminal the document never held: upkeep reads, no write.
  let mark = w.fake.calls.length;
  w.fake.remove(spare);
  await w.synchronize();
  await upkeepRan(w, mark);
  mark = w.fake.calls.length;
  // A labelled newcomer the app placed as it created it is left alone too.
  const appPlaced = fakeCoreAddress(4);
  w.fake.setDocument("herdr-app", {
    ...document,
    spaces: [
      {
        ...document.spaces[0]!,
        tabs: [...document.spaces[0]!.tabs, tab("c", "C", appPlaced)],
      },
    ],
  });
  expect(
    w.fake.create({ labels: { "herdr.space": "mine", "herdr.tab": "a" } }),
  ).toBe(appPlaced);
  await w.synchronize();
  await upkeepRan(w, mark);
  await w.lease().runtime.appLayout.refresh();
  await maintainCoreAppLayout(w.lease(), [appPlaced]);
  expect(w.fake.calls.slice(mark).some((c) => c.method === "doc.set")).toBe(
    false,
  );
  expect(doc(w).version).toBe(version + 1);
  expect(writes(w)).toEqual([]);
  expect(w.fake.terminal(placed)!.labels.where).toBe("Mine / A");
});

test("an unnamed space is written with its folder and without a placeholder name", async () => {
  const w = await coreWorld({ coreId: "unnamed-core" });
  worlds.push(w);
  await connected(w, { document: { spaces: [] } });
  const address = w.fake.create({
    cwd: "/srv/example/api",
    labels: { "herdr.space": "s-api", "herdr.tab": "tab-api" },
  });
  await until(() => holds(w, address));
  const space = (doc(w).value!.spaces as Raw[]).find((s) => s.id === "s-api")!;
  expect(space.folder).toBe("/srv/example/api");
  expect(space.name).toBe("");
  expect(JSON.stringify(doc(w).value)).not.toContain("Herdr space");
  await until(() => !!w.fake.terminal(address)!.labels.where);
  // The caption reads as Herdr names the space: from its folder.
  expect(w.fake.terminal(address)!.labels.where).toBe("api / 1");
  const [room] = (await w.rows()).workspaces.filter(
    (r) => r.workspace_id === "hc:space:s-api",
  );
  expect(room).toMatchObject({ label: "api", label_derived_from: "folder" });
});

test("a legacy import keeps an unnamed space's folder and never captions a terminal it did not place", async () => {
  const topology = memoryCoreTopologyPort([
    { core_id: "import-core", revision: 0, rooms: [] },
  ]);
  const w = await coreWorld({ coreId: "import-core", topology });
  worlds.push(w);
  const app = w.fake.create({
    cwd: "/srv/example/app",
    labels: { "herdr.space": "app", "herdr.tab": "x", where: "App / X" },
  });
  const loose = w.fake.create({
    cwd: "/srv/example/loose",
    labels: { "herdr.space": "loose", "herdr.tab": "loose-1" },
  });
  await connected(w, {
    document: {
      spaces: [{ id: "app", name: "App", tabs: [tab("x", "X", app)] }],
    },
  });
  await w.core.importLayout("box");
  const loosely = (doc(w).value!.spaces as Raw[]).find(
    (s) => s.id === "loose",
  )!;
  expect(loosely).toMatchObject({ name: "", folder: "/srv/example/loose" });
  expect(writes(w).filter((c) => target(c) === app)).toEqual([]);
  expect(w.fake.terminal(app)!.labels.where).toBe("App / X");
  expect(w.fake.terminal(loose)!.labels.where).toBe("loose / 1");
});

test("a removed terminal's tab leaves the document and Town", async () => {
  const w = await coreWorld({ coreId: "removal-core" });
  worlds.push(w);
  const one = w.fake.create({ name: "crew-1" });
  const two = w.fake.create({ name: "crew-2" });
  const shared = w.fake.create({ name: "pair" });
  await connected(w, {
    document: {
      spaces: [
        {
          id: "crew",
          name: "Crew",
          tabs: [
            tab("crew-1", "crew-1", one),
            tab("crew-2", "crew-2", two),
            // A desk core removed long ago: core answers not_found for it.
            tab("crew-0", "crew-0", "t90"),
            {
              id: "pair",
              name: "Pair",
              root: {
                id: "row",
                type: "row",
                children: [block(shared), block("t91")],
              },
            },
            tab("notes", "Notes", null),
          ],
        },
      ],
    },
  });
  const deskTabs = async () =>
    (await w.rows()).tabs
      .filter((t) => t.workspace_id === "hc:space:crew")
      .map((t) => t.label);
  expect(await deskTabs()).toEqual([
    "crew-1",
    "crew-2",
    "crew-0",
    "Pair",
    "Notes",
  ]);
  expect(writes(w)).toEqual([]);
  w.fake.remove(two);
  await until(() => !holds(w, two));
  const crew = (doc(w).value!.spaces as Raw[])[0]!;
  expect(crew.tabs.map((t: Raw) => t.id)).toEqual(["crew-1", "pair", "notes"]);
  // The pair tab keeps its live pane; only the removed terminal went.
  expect(crew.tabs[1].root.children).toEqual([block(shared)]);
  await w.lease().runtime.appLayout.refresh();
  expect(await deskTabs()).toEqual(["crew-1", "Pair", "Notes"]);
  expect(writes(w).filter((c) => c.method !== "doc.set")).toEqual([]);
});

test("a new terminal labelled herdr.space=crew joins Crew, not a folder room", async () => {
  const w = await coreWorld({ coreId: "crew-core" });
  worlds.push(w);
  const first = w.fake.create({
    name: "crew-1",
    cwd: "/srv/example/worktrees/crew-1",
    labels: { "herdr.space": "crew", "herdr.tab": "crew-1" },
  });
  await connected(w, {
    document: {
      spaces: [
        { id: "crew", name: "Crew", tabs: [tab("crew-1", "crew-1", first)] },
      ],
    },
  });
  const arrival = w.fake.create({
    name: "crew-1511",
    cwd: "/srv/example/worktrees/crew-1511",
    labels: { "herdr.space": "crew", "herdr.tab": "crew-1511" },
  });
  await until(() => holds(w, arrival));
  await w.lease().runtime.appLayout.refresh();
  const rows = await w.rows();
  expect(rows.panes.find((p) => p.pane_id === arrival)).toMatchObject({
    workspace_id: "hc:space:crew",
    tab_id: "hc:space:crew:tab:crew-1511",
  });
  expect(rows.workspaces.map((r) => r.label)).toEqual(["Crew"]);
  expect(rows.tabs.map((t) => t.label)).toEqual(["crew-1", "crew-1511"]);
  await until(() => !!w.fake.terminal(arrival)!.labels.where);
  expect(w.fake.terminal(arrival)!.labels.where).toBe("Crew / crew-1511");
  expect(
    writes(w)
      .filter((c) => c.method !== "doc.set")
      .every((c) => target(c) === arrival),
  ).toBe(true);
});

test("an arrival whose tab ID belongs to another space is not moved there", async () => {
  const w = await coreWorld({ coreId: "clash-core" });
  worlds.push(w);
  const owner = w.fake.create({ name: "app" });
  const document = {
    spaces: [
      { id: "app", name: "App", tabs: [tab("shared", "Shared", owner)] },
    ],
  };
  await connected(w, { document });
  const version = doc(w).version;
  const mark = w.fake.calls.length;
  w.fake.create({ labels: { "herdr.space": "crew", "herdr.tab": "shared" } });
  await w.synchronize();
  await upkeepRan(w, mark);
  expect(doc(w)).toEqual({ value: document, version });
  expect(writes(w)).toEqual([]);
});

test("a clashing arrival skipped in a run that writes is never kept", async () => {
  const w = await coreWorld({ coreId: "clash-keep-core" });
  worlds.push(w);
  const owner = w.fake.create({ name: "app" });
  const clash = w.fake.create({
    labels: { "herdr.space": "crew", "herdr.tab": "shared" },
  });
  const arrival = w.fake.create({
    name: "crew-2",
    cwd: "/srv/example/worktrees/crew-2",
    labels: { "herdr.space": "crew", "herdr.tab": "crew-2" },
  });
  // Both exist before World connects: no automatic upkeep places either.
  await connected(w, {
    document: {
      spaces: [
        { id: "app", name: "App", tabs: [tab("shared", "Shared", owner)] },
      ],
    },
  });
  expect(writes(w)).toEqual([]);
  // One run plans both; only the arrival is adopted and so kept.
  expect(await maintainCoreAppLayout(w.lease(), [clash, arrival])).toEqual([
    arrival,
  ]);
  expect(holds(w, arrival)).toBe(true);
  expect(holds(w, clash)).toBe(false);
  expect(
    w.fake.calls.filter((c) => c.method === "terminal.keep").map(target),
  ).toEqual([arrival]);
  expect(writes(w).some((c) => target(c) === clash)).toBe(false);
});

test("removeTerminal drops only that terminal's panes and the containers and tabs it emptied", () => {
  const raw = {
    spaces: [
      {
        id: "a",
        name: "",
        folder: "/srv/example/a",
        future: 1,
        tabs: [
          tab("solo", "Solo", "gone"),
          {
            id: "nested",
            name: "Nested",
            root: {
              id: "col",
              type: "column",
              children: [
                block("keep"),
                { id: "inner", type: "row", children: [block("gone")] },
                { id: "was-empty", type: "stack", children: [] },
                {
                  id: "floated",
                  type: "row",
                  children: [block("gone")],
                  floating: [block("keep-3")],
                },
              ],
              floating: [{ id: "f1", content: { terminal: "gone" } }],
            },
          },
          {
            // A desk that was split: its other pane moved out earlier.
            id: "split",
            name: "Split",
            root: {
              id: "split-row",
              type: "row",
              children: [
                { id: "split-col", type: "column", children: [block("gone")] },
              ],
            },
          },
          {
            id: "floats",
            name: "Floats",
            root: null,
            floating: [{ pane: block("gone"), rect: { x: 1 } }],
          },
          tab("empty", "Empty", null),
          tab("other", "Other", "keep-2"),
        ],
      },
      { id: "b", name: "B", tabs: [tab("only", "Only", "gone")] },
    ],
  };
  const document = new AppDocument(structuredClone(raw), 3);
  expect(document.removeTerminal("gone")).toBe(true);
  const spaces = document.raw.spaces as Raw[];
  expect(spaces.map((s) => s.id)).toEqual(["a", "b"]);
  expect(spaces[0].future).toBe(1);
  expect(spaces[0].folder).toBe("/srv/example/a");
  // An already empty tab is not this removal's to take.
  expect(spaces[0].tabs.map((t: Raw) => t.id)).toEqual([
    "nested",
    "empty",
    "other",
  ]);
  expect(spaces[0].tabs[0].root).toEqual({
    id: "col",
    type: "column",
    // The emptied row goes; an already empty one and one with floats stay.
    children: [
      block("keep"),
      { id: "was-empty", type: "stack", children: [] },
      { id: "floated", type: "row", children: [], floating: [block("keep-3")] },
    ],
    floating: [],
  });
  expect(spaces[1].tabs).toEqual([]);
  expect(document.removeTerminal("gone")).toBe(false);
  expect(document.removeTerminal("never")).toBe(false);
  document.validate();
});
