import { clock as fixtureTime } from "../testing/installTestClock";
import { createRoot, type Root } from "react-dom/client";
import "../../styles/tokens.css";
import "../../styles/base.css";
import {
  MEMORY_LIMITS,
  type MemoryAction,
  type MemoryCatalog,
  type MemoryTarget,
} from "../../../../shared/memory";
import type { TownSection } from "../../../../shared/townSections";
import { writeHostsFilter } from "../hostsFilter";
import { worldRuntimeStore } from "../runtimeStore";
import {
  LibraryInPlaceFixture,
  libraryFixtureLayout,
} from "../town/libraryInPlace.fixture";
import { requestLibrary } from "./libraryRequest";
import type { MemoryLibraryRequest } from "./memoryEvents";
import {
  type MemoryClient,
  publishMemoryHosts,
  setMemoryClientForTests,
} from "./memoryClient";

/*
 * The Library's (#1027) ordering and ownership rules, opened in place in
 * Town (#1593), against a scripted client whose replies the checks release
 * by hand:
 * - an uncertain save keeps the draft on the revision it started from, so a
 *   second Save cannot overwrite an edit it never showed; a save that did
 *   land is recognised and closes the editor;
 * - a named host that disconnects becomes unavailable, never another host's
 *   agent with the same native ID;
 * - a search still under way when the reader or host changes never shows
 *   its matches, and live search runs again for the new one; another host
 *   is chosen on the hosts' section strip (towns-per-host 3.1), which World
 *   publishes for the two hosts; with the Hosts filter hiding both, no
 *   host's shelves or search show;
 * - a search reply arriving while a book is open keeps the book and its
 *   unsaved draft; going back from the book shows the results;
 * - a room renamed while the Library is open changes no project: its table,
 *   its case and the reader's card keep World's project name, never a room's.
 * Limits: one desktop viewport, a scripted client rather than the service
 * (the service's own refusals are covered by server/src/memory tests).
 * Every name is invented.
 */

const failures: string[] = [];
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(message);
};

type Call = {
  action: MemoryAction;
  target: MemoryTarget;
  params: Record<string, unknown>;
};
type Held = Call & { release(): void; fail(error: Error): void };

const A: MemoryTarget = { connection_id: "host-a", connection_generation: 1 };
const B: MemoryTarget = { connection_id: "host-b", connection_generation: 1 };
const names = { p1: "alpha-agent", p2: "beta-agent" };

/** World's Library section for a host, as the replica holds it. */
const section = (
  host: string,
  target: MemoryTarget,
  label: string,
  state: TownSection["state"] = "live",
): TownSection => ({
  id: `library/${host}`,
  place: "library",
  host,
  label,
  this_computer: host === "local",
  colour: null,
  state,
  reason: state === "offline" ? "This host is offline." : null,
  fix: null,
  as_of: null,
  count: null,
  needs_you: 0,
  actions: state === "live" ? ["edit"] : [],
  connection_id: target.connection_id,
  generation: 1,
  connections: [target.connection_id],
});
let sections: TownSection[] = [];
const publishSections = (aState: TownSection["state"] = "live") => {
  sections = [
    section("local", A, "Host A", aState),
    section("ssh:host-b", B, "Host B"),
  ];
};
// The page's replica holds no World: the sections ride on its state.
const replicaGet = worldRuntimeStore.get;
let seen: unknown;
let withSections = replicaGet();
worldRuntimeStore.get = () => {
  const state = replicaGet();
  if (state !== seen || withSections.sections !== sections) {
    seen = state;
    withSections = { ...state, sections };
  }
  return withSections;
};

/** One synthetic note per host; `external` edits it behind the page. */
const files = new Map<string, { content: string; revision: number }>();
const fileKey = (target: MemoryTarget) => target.connection_id;
function external(target: MemoryTarget, content: string) {
  const file = files.get(fileKey(target))!;
  file.content = content;
  file.revision += 1;
}

const calls: Call[] = [];
const held: Held[] = [];
/** Actions whose replies wait for a check to release them. */
const hold = new Set<MemoryAction>();
/** The next update's outcome: run, or run and then report uncertain. */
let nextUpdate: "ok" | "uncertain-landed" | "uncertain-lost" = "ok";

function catalog(target: MemoryTarget): MemoryCatalog {
  const file = files.get(fileKey(target))!;
  const now = Date.now();
  return {
    ...target,
    observed_at: now,
    projects: [{ id: "w1", label: "example-app", path: "/workspace/app" }],
    room_projects: { w1: "w1" },
    agents: ["p1", "p2"].map((id) => ({
      id,
      project_id: "w1",
      harness: "claude",
      path: "/workspace/app",
    })),
    sources: [
      {
        id: "notes",
        harnesses: ["claude"],
        kind: "memory",
        scope: "project",
        path: `/home/example/${target.connection_id}/memory`,
        shape: "directory",
        load: "startup-candidate",
        description: `Notes on ${target.connection_id}`,
        details: {},
        project_ids: ["w1"],
        agent_ids: ["p1", "p2"],
        state: "available",
      },
    ],
    entries: [
      {
        id: "e1",
        source_id: "notes",
        path: "note.md",
        size: file.content.length,
        modified_at: now,
        age_ms: 0,
        stale: false,
        state: "available",
        load: "startup-candidate",
        harness_loads: { claude: { mode: "startup-candidate" } },
      },
    ],
    unsupported: [],
    readers: ["p1", "p2"].map((agent_id) => ({
      agent_id,
      harness: "claude",
      counts: { instructions: 0, rules: 0, memory: 1 },
      files: [{ entry_id: "e1", kind: "memory", mode: "startup-candidate" }],
      missing_source_ids: [],
    })),
    past_readers: [],
    fixes: [],
    warnings: [],
    truncated: false,
    limits: MEMORY_LIMITS,
  };
}

function answer(call: Call): unknown {
  const file = files.get(fileKey(call.target))!;
  const { action, params } = call;
  if (action === "list") return catalog(call.target);
  if (action === "read")
    return {
      ...call.target,
      source_id: "notes",
      path: "note.md",
      content: file.content,
      revision: `r${file.revision}`,
      size: file.content.length,
      modified_at: Date.now(),
    };
  if (action === "search") {
    const entry = catalog(call.target).entries[0]!;
    return {
      ...call.target,
      query: params.query,
      matches: [{ entry, line: 1, excerpt: `found for ${params.agent_id}` }],
      scanned_bytes: 10,
      skipped: 0,
      truncated: false,
    };
  }
  if (action === "update") {
    if (params.revision !== `r${file.revision}`)
      throw new Error("conflict: The file changed since you opened it");
    const outcome = nextUpdate;
    nextUpdate = "ok";
    if (outcome === "uncertain-lost") {
      // The write never landed, and another editor changed the file.
      external(call.target, "EXTERNAL");
      throw new Error("uncertain: The host stopped answering");
    }
    file.content = String(params.content);
    file.revision += 1;
    if (outcome === "uncertain-landed")
      throw new Error("uncertain: The host stopped answering");
    return {
      ...call.target,
      source_id: "notes",
      path: "note.md",
      status: "updated",
      revision: `r${file.revision}`,
    };
  }
  throw new Error(`invalid: ${action} is not scripted`);
}

function call(
  action: MemoryAction,
  target: MemoryTarget,
  params: Record<string, unknown> = {},
): Promise<never> {
  const entry: Call = { action, target, params };
  calls.push(entry);
  return new Promise((resolve, reject) => {
    const advance = () => {
      try {
        resolve(answer(entry) as never);
      } catch (error) {
        reject(error);
      }
    };
    if (hold.has(action))
      held.push({ ...entry, release: advance, fail: reject });
    else setTimeout(advance, 5);
  });
}

const client: MemoryClient = {
  list: (target) => call("list", target),
  search: (target, query, filter = {}) =>
    call("search", target, { query, ...filter }),
  read: (target) => call("read", target),
  create: (target) => call("create", target),
  update: (target, _source, _path, revision, content) =>
    call("update", target, { revision, content }),
  remove: (target) => call("delete", target),
};

const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T & HTMLElement>(selector);
const $$ = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector),
];
const byText = (selector: string, text: string | RegExp) =>
  $$(selector).find((el) =>
    typeof text === "string"
      ? el.textContent?.includes(text)
      : text.test(el.textContent ?? ""),
  );
const content = () => $(".memory-content")?.textContent ?? "";
/** The reader's card (one desktop viewport: beside the Stacks). */
const card = () => $(".lamp-side .lamp-card");
/** An agent's name tag at its table: pressing it lights what it reads. */
const seat = (name: string) =>
  $(`.lamp-readers-pane button.lamp-name[aria-label^="${name}, "]`)!;
/** The lines search found, in the results beside the Stacks. */
const match = (text?: string) =>
  $$('.lamp-results section[aria-label="Lines"] .lamp-res').find(
    (one) => !text || one.textContent?.includes(text),
  );
/** What the side pane shows. */
const side = () => $(".lamp-side")?.getAttribute("aria-label");
/** The card stays over the results until it is closed. */
async function closeCard() {
  $<HTMLElement>('[aria-label="Close the reader’s card"]')!.click();
  await waitFor(() => !card(), "the reader's card never closed");
}
const tick = () => fixtureTime.advance(60);

async function waitFor<T>(
  read: () => T,
  message: string,
): Promise<NonNullable<T>> {
  const until = performance.now() + 6_000;
  for (;;) {
    const value = read();
    if (value) return value as NonNullable<T>;
    if (performance.now() > until) throw new Error(message);
    await fixtureTime.advance(20);
  }
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    "value",
  )!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

const mount = document.createElement("div");
document.body.append(mount);
let root: Root | null = null;

/**
 * A fresh Library over hosts A and B with untouched notes, opened in place
 * at `request` (as an agent window's Memory asks for it).
 */
async function open(request: MemoryLibraryRequest) {
  root?.unmount();
  setMemoryClientForTests(client);
  files.set("host-a", { content: "ORIGINAL", revision: 1 });
  files.set("host-b", { content: "B NOTE", revision: 1 });
  calls.length = 0;
  held.length = 0;
  hold.clear();
  publishSections();
  publishMemoryHosts([
    { ...A, label: "Host A", names },
    { ...B, label: "Host B", names },
  ]);
  requestLibrary(request);
  root = createRoot(mount);
  root.render(<LibraryInPlaceFixture layout={libraryFixtureLayout()} />);
  await waitFor(() => $(".lamp-file"), "the shelves never showed");
}

async function openNote() {
  $(".lamp-file")!.click();
  await waitFor(
    () => content() && !$(".memory-content[aria-busy=true]"),
    "the note never read",
  );
}

async function edit(text: string) {
  byText(".memory-book .memory-actions button", "Edit")!.click();
  type(
    await waitFor(() => $<HTMLTextAreaElement>(".memory-text"), "no editor"),
    text,
  );
}

const save = () =>
  byText(".memory-book .memory-actions button", /^Save$/)!.click();
const updates = () =>
  calls.filter((c) => c.action === "update").map((c) => c.params.revision);

async function uncertainLost() {
  await open({ connectionId: "host-a", agentId: "p1" });
  await openNote();
  await edit("MINE");
  nextUpdate = "uncertain-lost";
  save();
  await waitFor(
    () => byText(".memory-notice", "doesn't match your text"),
    "an uncertain save that did not land gave no reconcile notice",
  );
  check(
    $<HTMLTextAreaElement>(".memory-text")?.value === "MINE",
    "the uncertain save lost the draft",
  );
  save();
  await waitFor(
    () => byText(".memory-notice", "changed on the host"),
    "a second Save after the uncertain one did not conflict",
  );
  check(
    JSON.stringify(updates()) === '["r1","r1"]',
    `saves sent revisions ${JSON.stringify(updates())}, not the draft's r1 twice`,
  );
  check(
    files.get("host-a")!.content === "EXTERNAL",
    "the other editor's change was overwritten",
  );
  byText(".memory-notice button", "Load latest")!.click();
  await waitFor(
    () => content().includes("EXTERNAL"),
    "Load latest never showed the other editor's text",
  );
}

async function uncertainLanded() {
  await open({ connectionId: "host-a", agentId: "p1" });
  await openNote();
  await edit("MINE");
  nextUpdate = "uncertain-landed";
  save();
  await waitFor(
    () => byText(".memory-notice", "it has your text"),
    "an uncertain save that landed was not recognised",
  );
  check(!$(".memory-text"), "the editor stayed open after the save landed");
  check(content().includes("MINE"), "the landed text is not shown");
}

async function hostGoes() {
  await open({ connectionId: "host-a", agentId: "p1" });
  publishSections("offline");
  publishMemoryHosts([{ ...B, label: "Host B", names }]);
  await waitFor(
    () => byText(".lamp-notice", "Host A is no longer connected"),
    "losing the named host did not say so",
  );
  await tick();
  const lists = calls
    .filter((c) => c.action === "list")
    .map((c) => c.target.connection_id);
  check(
    JSON.stringify(lists) === '["host-a"]',
    `losing host A listed ${JSON.stringify(lists)}`,
  );
  check(!$(".lamp-file"), "shelves still show for a lost host");
  check(
    !$('select[aria-label="Host"]'),
    "a host picker shows another host as chosen",
  );
  byText(".lamp-notice button", "Open Host B")!.click();
  await waitFor(
    () =>
      calls.some(
        (c) => c.action === "list" && c.target.connection_id === "host-b",
      ) && byText(".lamp-host", "Host B"),
    "Open Host B never read host B",
  );
  check(!$(".lamp-scope"), "opening host B kept host A's agent as the reader");
  seat("alpha-agent").click();
  await waitFor(
    () => byText(".lamp-file", "note.md"),
    "host B's shelves never showed",
  );
}

/** Type into search; it starts by itself after a short pause. */
async function search(words: string) {
  type(
    $<HTMLInputElement>('.lamp-search input[aria-label="Search the Library"]')!,
    words,
  );
  await waitFor(
    () => held.find((c) => c.action === "search"),
    "the search never started",
  );
}
const searches = () => held.filter((c) => c.action === "search");

async function readerChangesMidSearch() {
  await open({ connectionId: "host-a", agentId: "p1" });
  hold.add("search");
  await search("note");
  seat("beta-agent").click();
  await waitFor(
    () => card()?.getAttribute("aria-label")?.endsWith("beta-agent"),
    "beta-agent's card never opened",
  );
  await closeCard();
  await tick();
  const pending = searches()[0]!;
  check(pending.params.agent_id === "p1", "the search did not name p1");
  pending.release();
  await tick();
  check(!match(), "p1's late matches showed with beta-agent chosen");
  const next = await waitFor(
    () => searches().find((c) => c.params.agent_id === "p2"),
    "search never ran again for beta-agent",
  );
  next.release();
  await waitFor(
    () => match("found for p2"),
    "beta-agent's matches never showed",
  );
  check(!match("found for p1"), "p1's matches showed beside beta-agent's");
}

async function hostChangesMidSearch() {
  await open({ connectionId: "host-a", agentId: "p1" });
  await closeCard();
  hold.add("search");
  await search("note");
  check(
    $(
      '.lamp-sections [role="tab"][data-section="library/local"]',
    )?.getAttribute("aria-selected") === "true",
    "the Library did not open on the named host's section",
  );
  $<HTMLButtonElement>(
    '.lamp-sections [role="tab"][data-section="library/ssh:host-b"]',
  )!.click();
  await waitFor(
    () =>
      calls.some(
        (c) => c.action === "list" && c.target.connection_id === "host-b",
      ),
    "choosing host B never read it",
  );
  searches()[0]!.release();
  await tick();
  check(!match(), "host A's late matches showed on host B");
  const next = await waitFor(
    () => searches().find((c) => c.target.connection_id === "host-b"),
    "search never ran again on host B",
  );
  next.release();
  await waitFor(() => match(), "host B's matches never showed");
}

async function everyHostHidden() {
  await open({ connectionId: "host-a", agentId: "p1" });
  await closeCard();
  hold.add("search");
  await search("note");
  searches()[0]!.release();
  await waitFor(() => match(), "host A's matches never showed");
  writeHostsFilter([]);
  try {
    await waitFor(
      () => byText(".lamp-sections", "The Hosts filter hides every host."),
      "the strip never said every host is hidden",
    );
    check(
      !$(".lamp-file") && !$(".lamp-search") && !match(),
      "the previous host's shelves or search stayed with every host hidden",
    );
    check(
      !$(".lamp-host")?.textContent?.includes("Host A"),
      "the band kept the previous host's name",
    );
  } finally {
    writeHostsFilter(null);
  }
}

async function searchReplyKeepsDraft() {
  await open({ connectionId: "host-a", agentId: "p1" });
  hold.add("search");
  await search("note");
  // Pressing the same agent's name tag again puts its light out; its
  // search goes on.
  seat("alpha-agent").click();
  await waitFor(() => !card(), "alpha-agent's card stayed");
  await openNote();
  await edit("UNSAVED REVIEW DRAFT");
  searches()[0]!.release();
  await waitFor(
    () => $(".lamp-file[data-hit]"),
    "the search reply never arrived",
  );
  await tick();
  check(
    side() === "Open book",
    `a search reply replaced the open book with ${side()}`,
  );
  check(
    $<HTMLTextAreaElement>(".memory-text")?.value === "UNSAVED REVIEW DRAFT",
    "a search reply discarded the unsaved draft",
  );
  (
    await waitFor(
      () => $('.lamp-side [aria-label="Close the book"]'),
      "the open book offers no way back",
    )
  ).click();
  await waitFor(
    () => side() === "Results" && match(),
    "going back from the book did not show the results",
  );
}

async function roomRenamed() {
  await open({ connectionId: "host-a", agentId: "p1" });
  // The project's table and case carry World's project name.
  const named = (label: string) =>
    $(`.lamp-table[aria-label="${label} table"]`) &&
    $(`.lamp-case[aria-label="${label} case"]`);
  await waitFor(() => named("example-app"), "the project is not named");
  publishMemoryHosts([
    {
      ...A,
      label: "Host A",
      names: { ...names, p1: "renamed-agent" },
      rooms: { w1: "example-app 42" },
    },
    { ...B, label: "Host B", names },
  ]);
  await waitFor(
    () => card()?.textContent?.includes("renamed-agent"),
    "the published change did not reach the Library",
  );
  check(named("example-app"), "a room's rename changed its project's name");
  check(
    !document.querySelector('[aria-label^="example-app 42"]'),
    "a table or case is named by its room",
  );
  check(
    !card()
      ?.querySelector(".lamp-who-sub")
      ?.textContent?.includes("example-app 42"),
    "the reader's card names its room as its project",
  );
}

async function run() {
  for (const [label, scenario] of [
    ["uncertain save, lost", uncertainLost],
    ["uncertain save, landed", uncertainLanded],
    ["named host disconnects", hostGoes],
    ["reader changes mid-search", readerChangesMidSearch],
    ["host changes mid-search", hostChangesMidSearch],
    ["every host hidden", everyHostHidden],
    ["search reply over an open draft", searchReplyKeepsDraft],
    ["room renamed while open", roomRenamed],
  ] as const) {
    try {
      await scenario();
    } catch (error) {
      failures.push(`${label}: ${String(error)}`);
    }
  }
}

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify(failures.slice(0, 30)),
    }),
  );
