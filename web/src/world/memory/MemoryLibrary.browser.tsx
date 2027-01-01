import { clock as fixtureTime } from "../testing/installTestClock";
import { isBackPending } from "../../systemBack";
import { observeCondition } from "../testing/browserEvents";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { TownLibrary } from "../town/TownLibrary";
import type { TownLayout } from "../town/townLayout";
import {
  LibraryInPlaceFixture,
  libraryFixtureLayout,
} from "../town/libraryInPlace.fixture";
import { AgentMemoryLink } from "./AgentMemoryLink";
import "../../styles/tokens.css";
import "../../styles/base.css";
import { requestLibrary } from "./libraryRequest";
import { memoryFixtureTouch } from "./memoryFixture";
import { setMemoryFixtureForTests } from "./memorySwitchFixture";
import { MEMORY_FIXTURE_TARGET } from "./memorySwitchFixture";
import { memoryCatalogState } from "./memoryClient";

/*
 * Town's Library, the Lamplight hall (#1593), against its synthetic host
 * (the `?memoryFixture` switch): search focus, a reader's books lit, the
 * reader's card and its counts, live search and its results, a book's edit,
 * save, conflict and delete, a new note, the first note in a missing memory
 * folder, project chips, compare, Made by agents, the Visitors' book, the
 * phone's tabs, a book a request names, stepping out and sixty readers
 * scrolling, on a laptop and a phone (with reduced motion: search and its
 * still marks only). Every path and name is invented.
 */

const phone = innerWidth < 640;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const label = `${phone ? "phone" : "desktop"}${reduced ? " (reduced motion)" : ""}`;
const failures: string[] = [];
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(`${label}: ${message}`);
};

setMemoryFixtureForTests(true);
// An agent window's Memory asks for the Library at its host and reader.
requestLibrary({ connectionId: "memory-fixture", agentId: "w1:p1" });
const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);
root.render(<LibraryInPlaceFixture layout={libraryFixtureLayout()} />);

const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T & HTMLElement>(selector);
const $$ = (selector: string, within: ParentNode = document) => [
  ...within.querySelectorAll<HTMLElement>(selector),
];
const byText = (
  selector: string,
  text: string | RegExp,
  within: ParentNode = document,
) =>
  $$(selector, within).find((el) =>
    typeof text === "string"
      ? el.textContent?.includes(text)
      : text.test(el.textContent ?? ""),
  );
const shown = (el: Element | null | undefined) =>
  Boolean(el && (el as HTMLElement).getClientRects().length);

async function waitFor<T>(
  read: () => T,
  message: string,
): Promise<NonNullable<T>> {
  const until = performance.now() + 8_000;
  for (;;) {
    const value = read();
    if (value) return value as NonNullable<T>;
    if (performance.now() > until) throw new Error(message);
    await tick(25);
  }
}

/**
 * Move the fixture's clock. A layer closed on a phone steps history back in
 * the real browser; time moves only once that step lands, or the step's own
 * timeout would run first and its late landing would read as the user's Back.
 */
async function tick(ms: number) {
  await observeCondition(() => !isBackPending(), "Back never landed");
  await fixtureTime.advance(ms);
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    "value",
  )!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

const key = (name: string, at: EventTarget = document.body) =>
  at.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));

/** The side pane: beside the Stacks on a laptop, a bottom sheet on a phone. */
const side = () => $(".lamp-side");
const sideIs = (title: string) =>
  side()?.getAttribute("aria-label") === title &&
  (!phone || title === "Results" || side()!.hasAttribute("data-sheet"));
const inSide = (selector: string, text: string | RegExp) =>
  side() ? byText(selector, text, side()!) : undefined;
const cardOf = (name: string) =>
  $(`.lamp-side .lamp-card[aria-label="Reader’s card: ${name}"]`);
const content = () =>
  side()?.querySelector(".memory-content")?.textContent ?? "";
const action = (name: string | RegExp) =>
  inSide(".memory-book .memory-actions button", name);
const search = () =>
  $<HTMLInputElement>('.lamp-search input[aria-label="Search the Library"]')!;
/** Where results show: the side on a laptop, the Readers tab on a phone. */
const results = () => $(".lamp-results");
const resultIn = (group: string, text: string | RegExp) => {
  const section = results()?.querySelector(`section[aria-label="${group}"]`);
  return section ? byText("button.lamp-res", text, section) : undefined;
};
/** A book's row in the Stacks, by its path. */
const file = (path: string, within: ParentNode = document) =>
  $$(".lamp-file", within).find(
    (row) => row.querySelector(".lamp-nm b")?.textContent === path,
  );
const theCase = (title: string) => $(`.lamp-case[aria-label="${title} case"]`);
/** A reader's name tag at its table. */
const nameTag = (name: string) =>
  $(`.lamp-readers-pane button.lamp-name[aria-label^="${name}, "]`);
const row = (name: string) =>
  nameTag(name)?.closest<HTMLElement>(".lamp-reader");

/** A phone shows one room at a time: Readers, Shelves or Made. */
async function room(id: "Readers" | "Results" | "Shelves" | "Made") {
  if (!phone) return;
  const tab = byText(".lamp-segs .lamp-seg", id);
  if (!tab) throw new Error(`the phone has no ${id} tab`);
  tab.click();
  await waitFor(
    () => tab.getAttribute("aria-selected") === "true",
    `the ${id} tab never opened`,
  );
}

/** Open every case so each shelf can be read. */
async function openCases() {
  const button = byText(".lamp-stacks .lamp-pane-h button", "Open all cases");
  if (!button) return;
  button.click();
  await waitFor(
    () => !$(".lamp-case[data-shut]"),
    "Open all cases left a case shut",
  );
}

/** Close the book back to what it came from. */
async function closeBook() {
  side()!.querySelector<HTMLElement>('[aria-label="Close the book"]')!.click();
  await waitFor(
    () => !side()?.querySelector(".memory-book"),
    "the book never closed",
  );
}

async function closeCard() {
  side()!
    .querySelector<HTMLElement>('[aria-label="Close the reader’s card"]')!
    .click();
  await waitFor(() => !$(".lamp-card"), "the reader's card never closed");
}

/** The side (or sheet) stays on screen and nothing in it scrolls sideways. */
async function fits(what: string) {
  await Promise.all(
    document.getAnimations().map((a) => a.finished.catch(() => {})),
  );
  // A laptop's side is the pane itself; a phone's is its sheet.
  const open = phone
    ? side()?.querySelector<HTMLElement>(".lamp-sheet-body")
    : side();
  if (!open || !shown(open))
    return failures.push(`${label}: ${what}: the side is not shown`);
  const box = open.getBoundingClientRect();
  check(
    box.left >= -0.5 && box.right <= innerWidth + 0.5,
    `${what}: the side spans ${box.left}–${box.right} in ${innerWidth}px`,
  );
  if (phone) {
    const scrolled: string[] = [];
    for (let at: HTMLElement | null = open; at; at = at.parentElement)
      if (at.scrollTop) scrolled.push(`${at.className}@${at.scrollTop}`);
    check(
      Math.abs(box.bottom - innerHeight) <= 1,
      `${what}: the phone's sheet ends at ${box.bottom}, not the bottom ${innerHeight} (scrolled: ${scrolled.join(", ")})`,
    );
  }
  const body = open.querySelector<HTMLElement>(".town-in-place-scroll-view")!;
  if (body.scrollWidth > body.clientWidth + 1) {
    const edge = body.getBoundingClientRect().left + body.clientWidth;
    const wide = [...body.querySelectorAll<HTMLElement>("*")].find(
      (el) => el.getBoundingClientRect().right > edge + 1,
    );
    failures.push(
      `${label}: ${what}: the side scrolls sideways (${body.scrollWidth} > ${body.clientWidth}), first past its edge: ${wide?.tagName}.${wide?.className}`,
    );
  }
}

/** The Library's looping animations: Lamplight has none. */
function loops() {
  const found: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule) visit(rule.cssRules);
      else if (
        rule instanceof CSSStyleRule &&
        rule.selectorText.includes("lamp") &&
        /infinite/.test(
          rule.style.animation || rule.style.animationIterationCount,
        )
      )
        found.push(rule.selectorText);
    }
  };
  for (const sheet of document.styleSheets) visit(sheet.cssRules);
  return found;
}

async function run() {
  // Opening from an agent's Memory lights what it reads, with its card,
  // and search is ready.
  const chrome = await waitFor(
    () => $(".town-in-place-chrome[data-hall]"),
    "the Library never opened in place",
  );
  await waitFor(
    () => cardOf("web-builder") && sideIs("Reader’s card"),
    "web-builder's card never showed",
  );
  check(
    document.activeElement === search(),
    `opening focused ${document.activeElement?.tagName}, not search`,
  );
  check(
    search().placeholder === "Search books, lines and readers",
    `search says "${search().placeholder}"`,
  );
  // The shared Close (PlaceClose) at the hall's top right, on a phone too,
  // beside a phone's ‹ Town.
  const close = $<HTMLButtonElement>(
    '.place-close[aria-label="Close Library"]',
  );
  check(
    shown(close) && (phone ? shown($(".lamp-back")) : !$(".lamp-back")),
    "Close is not at the hall's top right, or Back to Town not on a phone",
  );
  if (close) {
    const hall = $(".town-in-place-hall")!.getBoundingClientRect();
    const box = close.getBoundingClientRect();
    check(
      hall.right - box.right <= 16 && box.top - hall.top <= 16,
      `Close is not at the hall's top right: ${JSON.stringify([hall, box])}`,
    );
  }
  check(
    Boolean($(".lamp-segs")) === phone,
    "the Readers, Shelves and Made tabs are not a phone's alone",
  );
  check(
    chrome.querySelector(".lamp-scope")?.textContent?.includes("web-builder"),
    "search and made things are not scoped to web-builder",
  );
  check(
    row("web-builder")?.hasAttribute("data-sel") &&
      nameTag("web-builder")?.getAttribute("aria-pressed") === "true",
    "web-builder's name tag is not chosen",
  );
  await fits("reader's card");

  // Its books are lit and say how it loads them; the rest are dimmed.
  await openCases();
  check(
    $(".lamp-stacks[data-lighting]"),
    "the Stacks are not lit for a reader",
  );
  check($(".lamp-file[data-lit]"), "web-builder's books are not lit");
  check($(".lamp-file:not([data-lit])"), "every book is lit");
  const bar = $(".lamp-lightbar")?.textContent ?? "";
  check(
    /Lit for web-builder: Instructions \d+ · Rules \d+ · Memory \d+/.test(bar),
    `the light bar says "${bar}"`,
  );
  // The card's tabs agree with the name tag's counts.
  for (const tab of $$(".lamp-card .lamp-tab")) {
    const [, kind, n] = tab.textContent!.match(/^(\w+) (\d+)$/) ?? [];
    check(
      kind &&
        nameTag("web-builder")
          ?.closest(".lamp-reader")
          ?.querySelector(`[aria-label="${kind} ${n} for web-builder"]`),
      `the card's "${tab.textContent}" is not on the name tag`,
    );
  }
  // The Stacks render afresh as search starts and ends, so read each case
  // again rather than keep one.
  const webApp = {
    querySelectorAll: (s: string) => theCase("web-app")!.querySelectorAll(s),
  } as ParentNode;
  check(theCase("web-app"), "the Stacks have no web-app case");
  check(
    file("AGENTS.md", webApp)?.textContent?.includes("Hidden by another file"),
    "AGENTS.md does not read as hidden for Claude",
  );
  check(
    byText(
      ".lamp-shelf-note",
      "Refused: The folder is a link that leaves its home",
    ),
    "the refused shelf gives no reason",
  );
  check($(".lamp-case[aria-label='Yours case']"), "the Stacks have no Yours");

  // "/" and any letter typed outside a field go to search.
  search().blur();
  key("/");
  check(document.activeElement === search(), "/ did not focus search");
  search().blur();
  key("p");
  check(document.activeElement === search(), "a letter did not focus search");

  // Live search: typing alone searches; found books carry a still mark.
  if (!phone) await closeCard();
  type(search(), "privacy");
  await waitFor(
    () => resultIn("Lines", /^privacy\.md:\d/),
    "typing never showed privacy.md's line in the results",
  );
  await waitFor(
    () => $(".lamp-file[data-hit]"),
    "the found book has no match mark",
  );
  check(
    byText(".lamp-file[data-hit] .lamp-badge", "match"),
    "the found book has no match badge",
  );
  if (phone)
    check(
      byText(".lamp-segs .lamp-seg", "Results"),
      "the phone's Readers tab is not Results while searching",
    );
  else check(sideIs("Results"), "the results are not beside the Stacks");
  const looping = loops();
  check(!looping.length, `${looping.join(", ")} loop`);
  if (reduced) {
    const moving = $$(".lamp, .lamp *").find((el) => {
      const style = getComputedStyle(el);
      return (
        style.animationName !== "none" ||
        parseFloat(style.transitionDuration) > 0
      );
    });
    check(!moving, `${moving?.className} moves under reduced motion`);
  }
  $(".lamp-clear")!.click();
  await waitFor(
    () => search().value === "" && !results(),
    "clearing the search left its results",
  );
  if (reduced) return;

  // Long after the hall rose, its painted band and tables span their boxes.
  const band = $(".lamp-hallband")!;
  check(
    band.querySelector("canvas")!.getBoundingClientRect().width >=
      band.getBoundingClientRect().width - 1,
    "the hall's band is painted short of its width",
  );
  const table = $(".lamp-table-h")!;
  check(
    table.querySelector("canvas")!.getBoundingClientRect().width >=
      table.getBoundingClientRect().width - 2,
    "a reading table is painted short of its width",
  );

  // Read a book.
  await room("Shelves");
  file("testing.md", webApp)!.click();
  await waitFor(
    () => sideIs("Open book") && content().includes("Browser tests need"),
    "the book never read",
  );
  check(
    byText(".lamp-side .lamp-who-chip", "web-builder"),
    "the book does not say who reads it",
  );
  check(
    row("web-builder")?.hasAttribute("data-reads"),
    "the book's reader is not lit at its table",
  );
  await fits("book");

  // Edit and save.
  action("Edit")!.click();
  const area = await waitFor(
    () => side()!.querySelector<HTMLTextAreaElement>(".memory-text"),
    "Edit opened no editor",
  );
  type(area, "# Testing\n\nRun the browser lane before pushing.\n");
  action("Save")!.click();
  await waitFor(
    () =>
      inSide(".memory-notice", "Saved.") && content().includes("browser lane"),
    "the save never landed",
  );

  // A save over someone else's change is refused and keeps your text.
  action("Edit")!.click();
  type(
    await waitFor(() => $<HTMLTextAreaElement>(".memory-text"), "no editor"),
    "mine",
  );
  memoryFixtureTouch("fx-web-memory", "testing.md", "# Testing\n\nTheirs.\n");
  action("Save")!.click();
  await waitFor(
    () => inSide(".memory-notice", "changed on the host"),
    "no conflict notice",
  );
  check(
    $<HTMLTextAreaElement>(".memory-text")?.value === "mine",
    "the conflict lost your text",
  );
  inSide(".memory-notice button", "Load latest")!.click();
  await waitFor(
    () => content().includes("Theirs."),
    "Load latest never read theirs",
  );

  // The switch's uncertain write keeps your text on the revision you read,
  // so saving again conflicts with the edit made elsewhere.
  action("Edit")!.click();
  type(
    await waitFor(() => $<HTMLTextAreaElement>(".memory-text"), "no editor"),
    "lost [uncertain]",
  );
  action("Save")!.click();
  await waitFor(
    () => inSide(".memory-notice", "doesn't match your text"),
    "an uncertain save gave no reconcile notice",
  );
  check(
    $<HTMLTextAreaElement>(".memory-text")?.value === "lost [uncertain]",
    "the uncertain save lost your text",
  );
  action("Save")!.click();
  await waitFor(
    () => inSide(".memory-notice", "changed on the host"),
    "saving again after an uncertain save did not conflict",
  );
  inSide(".memory-notice button", "Load latest")!.click();
  await waitFor(
    () => content().includes("Edited elsewhere"),
    "Load latest never read the edit made elsewhere",
  );

  // Delete asks first; Keep it keeps it.
  action("Delete")!.click();
  const confirm = await waitFor(
    () => $('[role="alertdialog"]'),
    "Delete did not ask",
  );
  check(
    document.activeElement?.textContent === "Delete",
    "the confirmation's Delete is not focused",
  );
  check(
    confirm.textContent?.includes("MEMORY.md still lists it"),
    "no index hint on a topic",
  );
  byText('[role="alertdialog"] button', "Keep it")!.click();
  await waitFor(
    () => !$('[role="alertdialog"]'),
    "Keep it did not close the question",
  );
  check(content().includes("Edited elsewhere"), "Keep it lost the book");
  action("Delete")!.click();
  await waitFor(() => $('[role="alertdialog"]'), "Delete did not ask again");
  byText('[role="alertdialog"] button', /^Delete$/)!.click();
  await waitFor(
    () =>
      !side()?.querySelector(".memory-book") &&
      file("MEMORY.md", webApp) &&
      !file("testing.md", webApp),
    "the deleted book stayed on its shelf",
  );

  // A new note on Claude's memory shelf.
  const memory = file("MEMORY.md", webApp)!.closest<HTMLElement>(
    ".lamp-shelf",
  )!;
  byText("button.lamp-add", "Add a note", memory)!.click();
  const name = await waitFor(
    () => $<HTMLInputElement>('input[aria-label="Note name"]'),
    "Add a note opened no name",
  );
  type(name, "choices");
  type($<HTMLTextAreaElement>(".memory-text")!, "# Choices\n\nShip small.\n");
  check(
    inSide(".memory-editor", "Add it to MEMORY.md too"),
    "no hint that Claude needs the index",
  );
  action("Create")!.click();
  await waitFor(
    () => sideIs("Open book") && content().includes("Ship small."),
    "the new note never opened",
  );
  await closeBook();
  await waitFor(
    () => file("choices.md", webApp),
    "the new note is not on its shelf",
  );

  // Search what this agent reads (it was opened for web-builder).
  if (cardOf("web-builder")) await closeCard();
  await room("Readers");
  type(search(), "release");
  const match = await waitFor(
    () => resultIn("Lines", /^release\.md:\d/),
    "search found nothing in release.md",
  );
  check(resultIn("Lines", /^MEMORY\.md:/), "search missed the index's line");
  check(
    !resultIn("Lines", "old-hosting.md"),
    "search reached files this agent does not read",
  );
  match.click();
  await waitFor(
    () => sideIs("Open book") && content().includes("Tag only after"),
    "a match never opened",
  );
  await closeBook();
  await waitFor(
    () => resultIn("Lines", /^release\.md:/),
    "closing the book did not go back to the results",
  );
  // The arrow keys and Enter pick a result.
  key("ArrowDown", search());
  await waitFor(() => $(".lamp-res[data-kb]"), "ArrowDown chose no result");
  key("Enter", search());
  await waitFor(
    () => sideIs("Open book"),
    "Enter did not open the chosen result",
  );
  await closeBook();
  $(".lamp-clear")!.click();
  await waitFor(() => !results(), "clearing the search left its results");

  // Another agent, found by name: its card, a missing file to create and
  // a first note in a missing folder.
  await findAgent("docs-writer");
  check(
    $(".lamp-scope")?.textContent?.includes("docs-writer"),
    "search did not follow the chosen reader",
  );
  check(
    !file("MEMORY.md", webApp)?.hasAttribute("data-lit"),
    "docs-writer lights web-app's memory",
  );
  await fits("another reader");
  if (phone) await closeCard();
  await room("Shelves");
  await openCases();
  const docs = {
    querySelectorAll: (s: string) => theCase("docs-site")!.querySelectorAll(s),
  } as ParentNode;
  check(theCase("docs-site"), "the Stacks have no docs-site case");
  byText("button.lamp-add", "Create AGENTS.md", docs)!.click();
  await waitFor(
    () =>
      $<HTMLInputElement>('input[aria-label="Note name"]') ?? $(".memory-text"),
    "Create AGENTS.md opened no editor",
  );
  check(sideIs("Open book"), "Create did not open the book");
  await closeBook();
  check(
    byText(".lamp-shelf-note", "No memory yet in", docs),
    "the missing memory folder does not say adding makes it",
  );
  byText("button.lamp-add", "Add the first note", docs)!.click();
  type(
    await waitFor(
      () => $<HTMLInputElement>('input[aria-label="Note name"]'),
      "the first note opened no name",
    ),
    "first",
  );
  type($<HTMLTextAreaElement>(".memory-text")!, "# First\n\nHello.\n");
  action("Create")!.click();
  await waitFor(
    () => sideIs("Open book") && content().includes("Hello."),
    "the first note in a missing folder never opened",
  );
  await closeBook();
  await waitFor(
    () => file("first.md", docs),
    "the first note is not on its shelf",
  );

  // The new documented harness has its own project and user instructions;
  // a kind it has no files of is never zero.
  await room("Readers");
  await findAgent("opencode");
  await waitFor(
    () => byText(".lamp-card .lamp-tab", "Instructions 2"),
    "OpenCode's card does not count two instructions",
  );
  check(
    $$(".lamp-card .lamp-list button").filter((one) =>
      one.textContent?.startsWith("AGENTS.md"),
    ).length === 2,
    "OpenCode lacks project and user AGENTS.md",
  );
  const missingKind = row("opencode-builder")?.querySelector<HTMLButtonElement>(
    "button.lamp-cnt[disabled]",
  );
  check(
    missingKind?.getAttribute("aria-label")?.match(/ has no \w+ files$/),
    "a kind OpenCode has no files of is not marked as none",
  );
  await fits("OpenCode reader");
  await closeCard();

  // A project chip narrows the readers and the Stacks.
  byText(".lamp-chips .lamp-chip", "docs-site")!.click();
  await waitFor(
    () =>
      $$(".lamp-table").length === 1 &&
      $(".lamp-table")!.getAttribute("aria-label") === "docs-site table",
    "the docs-site chip did not narrow the reading room",
  );
  check(!theCase("web-app"), "the docs-site chip kept web-app's case");
  byText(".lamp-chips .lamp-chip", /^All/)!.click();
  await waitFor(() => $$(".lamp-table").length > 1, "All never came back");

  // Compare two readers: A and B marks, and what only each reads.
  nameTag("web-builder")!.click();
  await waitFor(() => cardOf("web-builder"), "web-builder's card never opened");
  const compare = $<HTMLSelectElement>(
    '.lamp-card select[aria-label="Compare with"]',
  )!;
  compare.value = "p2";
  compare.dispatchEvent(new Event("change", { bubbles: true }));
  const list = await waitFor(
    () => $('[aria-label="Compare web-builder with web-reviewer"]'),
    "compare never listed the two readers",
  );
  check(
    ["Only web-builder", "Only web-reviewer", "Both"].every((one) =>
      byText(".lamp-sub", one, list),
    ),
    "compare does not list Only A, Only B and Both",
  );
  check($(".lamp-lightbar .lamp-legend"), "the light bar has no A/B legend");
  check($(".lamp-file[data-litb]"), "web-reviewer's books carry no B");
  inSide("button", "Stop comparing")!.click();
  await waitFor(() => !$(".lamp-file[data-litb]"), "Stop comparing kept B");
  await closeCard();

  // What agents made: the notice board on a laptop, the Made tab on a phone.
  byText(".lamp-lightbar button", "Clear")?.click();
  byText(".lamp-scope button", "Show everything")?.click();
  await room("Made");
  const made = await waitFor(
    () => $$(".lamp-cork [data-artefact-id]").find(shown) ?? undefined,
    "the board never showed what agents made",
  );
  if (!phone)
    check(sideIs("Notice board"), "the board is not beside the Stacks");
  (made.querySelector<HTMLElement>("button") ?? made).click();
  await waitFor(
    () =>
      sideIs("Made by agents") &&
      side()!.querySelector(".library-artefact-reader"),
    "a made thing never opened",
  );
  await fits("made thing");
  key("Escape", document.activeElement ?? document.body);
  await waitFor(
    () => !side()?.querySelector(".library-artefact-reader"),
    "Escape did not close the made thing",
  );

  // The Visitors' book: past readers, one whose project still runs and one
  // whose project is gone.
  await room("Readers");
  const visitor = (name: string) =>
    $(`.lamp-visitors button[aria-label^="${name}, "]`);
  visitor("porter")!.click();
  await waitFor(() => cardOf("porter"), "porter's card never opened");
  check(
    inSide(".lamp-stamp", "Past reader · left"),
    "porter is not stamped a past reader",
  );
  check(
    inSide(".lamp-note-line", "porter has stopped"),
    "porter's card does not say it stopped",
  );
  check(
    $(".lamp-lightbar")?.textContent?.includes("(past reader)"),
    "the light bar does not say porter is past",
  );
  await fits("past reader");
  if (phone) await closeCard();
  visitor("archivist")!.click();
  await waitFor(
    () => inSide(".lamp-note-line", "has no agent with memory running now"),
    "archivist's gone project gives no reason",
  );

  // A phone's tabs show one room at a time.
  if (phone) {
    await closeCard();
    await room("Shelves");
    check(
      shown($(".lamp-stacks")) && !shown($(".lamp-readers-pane")),
      "Shelves does not show the Stacks alone",
    );
    await room("Made");
    check(
      shown($(".lamp-board")) && !shown($(".lamp-stacks")),
      "Made does not show the board alone",
    );
    await room("Readers");
  }

  // `herdr-world open library` names a book: it opens on the desk.
  requestLibrary({ connectionId: "memory-fixture", entryId: "fx-11" });
  await waitFor(
    () => sideIs("Open book") && content().includes("use synthetic data"),
    "the book a request named never opened",
  );

  // Escape steps out one layer at a time until Town is back.
  for (let step = 0; step < 8 && $(".town-in-place-chrome"); step++) {
    key("Escape", document.activeElement ?? document.body);
    await tick(25);
  }
  await waitFor(
    () => !$(".town-in-place-chrome"),
    "Escape never stepped out of the Library",
  );

  // The no-capable-host preview state has neither sign nor Memory entry.
  flushSync(() => root.render(null));
  setMemoryFixtureForTests(true, true);
  flushSync(() =>
    root.render(
      <>
        <TownLibrary layout={{} as TownLayout} />
        <AgentMemoryLink
          connectionId="memory-fixture"
          agentId="p4"
          harness="letta"
        />
      </>,
    ),
  );
  check(!$(".town-library-sign"), "unsupported-only host has a Library sign");
  check(
    !host.textContent?.includes("Memory"),
    "unsupported agent has a Memory entry",
  );

  await crowd();
}

/** Find an agent by name in the search, and open its card. */
async function findAgent(name: string) {
  // An open card stays over the results, so close it first.
  if ($(".lamp-card")) await closeCard();
  type(search(), name);
  const found = await waitFor(
    () => resultIn("Readers", name),
    `searching "${name}" never found the agent`,
  );
  found.click();
  await waitFor(
    () =>
      $(`.lamp-card[aria-label^="Reader’s card: ${name}"]`) &&
      sideIs("Reader’s card"),
    `choosing ${name} never opened its card`,
  );
  // The search found the agent and ends; its card stays.
  await tick(500);
  check(
    sideIs("Reader’s card") && search().value === "",
    `choosing ${name} left the search "${search().value}"`,
  );
}

/**
 * Sixty readers (the `=crowd` switch): every one is listed in a reading
 * room that scrolls, the Visitors' book last, and any one is found by name.
 */
async function crowd() {
  flushSync(() => root.render(null));
  setMemoryFixtureForTests(true, false, false, true);
  requestLibrary({ connectionId: "memory-fixture" });
  root.render(<LibraryInPlaceFixture layout={libraryFixtureLayout()} />);
  await waitFor(
    () => $$(".lamp-reader").length === 60,
    `the crowded Library lists ${$$(".lamp-reader").length} of 60 readers`,
  );
  const scroll = $(".lamp-readers-pane .town-in-place-scroll")!;
  const view = scroll.querySelector<HTMLElement>(".town-in-place-scroll-view")!;
  await waitFor(
    () => scroll.hasAttribute("data-scrolls"),
    "sixty readers do not scroll",
  );
  check(
    view.scrollHeight > view.clientHeight + 100,
    `the reading room is ${view.scrollHeight}px in ${view.clientHeight}px`,
  );
  check(
    shown(scroll.querySelector(".town-in-place-scroll-bar")),
    "the reading room has no scrollbar",
  );
  view.scrollTop = view.scrollHeight;
  await tick(25);
  const visitors = $(".lamp-visitors")!.getBoundingClientRect();
  const bottom = view.getBoundingClientRect().bottom;
  check(
    visitors.top < bottom && visitors.bottom <= bottom + 1,
    "scrolling to the end does not show the Visitors' book",
  );
  const last = $$(".lamp-reader").at(-1)!.getBoundingClientRect();
  check(
    last.top < bottom,
    "scrolling to the end does not reach the last reader",
  );

  await findAgent("reader-27");
  check(cardOf("reader-27"), "reader-27's card did not open");
  if (phone) {
    await closeCard();
    $(".lamp-back")!.click();
  } else $<HTMLButtonElement>(".town-in-place-hall .place-close")!.click();
  await waitFor(
    () => !$(".town-in-place-chrome"),
    "Close never closed the Library",
  );
}

async function windowsHost() {
  flushSync(() => root.render(null));
  setMemoryFixtureForTests(true, false, false, false, true);
  requestLibrary({ connectionId: "memory-fixture" });
  root.render(<LibraryInPlaceFixture layout={libraryFixtureLayout()} />);
  await waitFor(
    () => memoryCatalogState(MEMORY_FIXTURE_TARGET)?.catalog?.read_only_reason,
    "read-only host did not publish its editing authority",
  );
  await waitFor(() => file("CLAUDE.md"), "read-only host has no book");
  await room("Shelves");
  file("CLAUDE.md")!.click();
  await waitFor(() => content().length > 0, "read-only book did not read");
  check(!action("Edit") && !action("Delete"), "read-only host offered an edit");
  check(
    document.body.textContent?.includes(
      "Editing on this Windows host needs herdr-core's safe file operations (requested upstream)",
    ),
    "read-only host has no reason",
  );
}

run()
  .then(windowsHost)
  .catch((error) => failures.push(`${label}: ${String(error)}`))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify(failures.slice(0, 30)),
    }),
  );
