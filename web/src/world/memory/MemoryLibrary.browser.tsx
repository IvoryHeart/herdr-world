import { clock as fixtureTime } from "../testing/installTestClock";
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
import { memoryFixtureTouch, setMemoryFixtureForTests } from "./memoryFixture";

/*
 * Town's Library opened in place (#1593) against its synthetic host (the
 * `?memoryFixture` switch): live search with its glow and results card, the
 * readers' tags and their counts, what an agent reads, a book's edit, save,
 * conflict and delete, a new note, the first note in a missing memory
 * folder, Made by agents, past readers, All shelves and stepping out, on a
 * laptop and a phone (with reduced motion: search and its still glow only).
 * Every path and name is invented.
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
    await fixtureTime.advance(25);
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

/** The open card: beside its object on a laptop, a bottom sheet on a phone. */
const card = () => $(phone ? ".town-in-place-sheet" : ".town-in-place-card");
const cardId = () => card()?.dataset.card ?? null;
const inCard = (selector: string, text: string | RegExp) =>
  card() ? byText(selector, text, card()!) : undefined;
const book = (name: string) => inCard(".memory-book-row", name);
const content = () =>
  card()?.querySelector(".memory-content")?.textContent ?? "";
const action = (name: string | RegExp) =>
  inCard(".memory-book .memory-actions button", name);
const search = () =>
  $<HTMLInputElement>('.town-library-bar input[aria-label="Search memory"]')!;
const level = () => $(".town-in-place-chrome")?.dataset.level ?? null;

/** The card stays on screen and nothing in it scrolls sideways. */
async function fits(what: string) {
  await Promise.all(
    document
      .getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => {})),
  );
  const open = card();
  if (!open) return failures.push(`${label}: ${what}: no card is open`);
  const box = open.getBoundingClientRect();
  check(
    box.left >= -0.5 && box.right <= innerWidth + 0.5,
    `${what}: the card spans ${box.left}–${box.right} in ${innerWidth}px`,
  );
  if (phone)
    check(
      Math.abs(box.bottom - innerHeight) <= 1,
      `${what}: the phone's sheet ends at ${box.bottom}, not the bottom ${innerHeight}`,
    );
  const body = open.querySelector<HTMLElement>(".town-in-place-card-body")!;
  if (body.scrollWidth > body.clientWidth + 1) {
    const edge = body.getBoundingClientRect().left + body.clientWidth;
    const wide = [...body.querySelectorAll<HTMLElement>("*")].find(
      (el) => el.getBoundingClientRect().right > edge + 1,
    );
    failures.push(
      `${label}: ${what}: the card scrolls sideways (${body.scrollWidth} > ${body.clientWidth}), first past its edge: ${wide?.tagName}.${wide?.className}`,
    );
  }
}

/** The page's looping animations on a Library mark that apply here. */
function loopingGlows() {
  const found: string[] = [];
  const visit = (rules: CSSRuleList, condition: string | null) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule)
        visit(rule.cssRules, rule.conditionText);
      else if (
        rule instanceof CSSStyleRule &&
        rule.selectorText.includes("town-library-mark") &&
        /infinite/.test(
          rule.style.animation || rule.style.animationIterationCount,
        ) &&
        (!condition || matchMedia(condition).matches)
      )
        found.push(rule.selectorText);
    }
  };
  for (const sheet of document.styleSheets) visit(sheet.cssRules, null);
  return found;
}

/** Leave a book for the card it came from. */
async function backFromBook(to: string | null) {
  card()!.querySelector<HTMLElement>(".memory-book .memory-back")!.click();
  await waitFor(() => cardId() === to, `Back left the book for ${cardId()}`);
}

async function run() {
  // Opening from another view lands in the reading room with search ready
  // and the agent's reading list beside it.
  await waitFor(() => level() === "1", "the Library never opened in place");
  await waitFor(
    () => cardId() === "what:w1:p1",
    "web-builder's list never showed",
  );
  check(
    document.activeElement === search(),
    `opening focused ${document.activeElement?.tagName}, not search`,
  );
  check(
    phone
      ? !$(".town-in-place-card") && shown($(".town-in-place-sheet"))
      : !$(".town-in-place-sheet") && shown($(".town-in-place-card")),
    "the card is not a sheet on a phone and beside the building on a laptop",
  );

  // The readers' tags: three counts each, short on a phone; agents that
  // can't read here are a note, not a tag.
  const chip = await waitFor(
    () => $('.town-library-chip[aria-label^="web-builder: Memory "]'),
    "web-builder's tag has no Memory count",
  );
  check(
    (phone ? /^M \d+$/ : /^Memory \d+$/).test(chip.textContent?.trim() ?? ""),
    `web-builder's Memory chip reads "${chip.textContent}"`,
  );
  check(
    $$(".town-library-tag:not(.is-note)").every(
      (tag) => !/helper|no-memory-app/.test(tag.textContent ?? ""),
    ),
    "an agent that can't read here has a tag",
  );
  check(
    byText(".town-library-tag.is-note", /\d+ not read here/),
    "no note of the agents that can't read here",
  );

  // Live search: typing alone searches, the found books glow and the
  // results card shows.
  type(search(), "privacy");
  await waitFor(
    () =>
      cardId() === "results" &&
      inCard(".memory-match .memory-book-name", /^privacy\.md:/),
    "typing never showed privacy.md in the results",
  );
  await waitFor(
    () => $('.town-library-mark[data-mark="found"]'),
    "the found book does not glow",
  );
  // The test clock stops CSS animation, so read the glow's own rules: a
  // looping glow applies only where its media condition matches.
  const looping = loopingGlows();
  if (reduced)
    check(!looping.length, `${looping.length} glows loop under reduced motion`);
  else check(looping.length, "the found books' glow does not pulse");
  await fits("results");
  inCard(".memory-search-head button", "Back to shelves")!.click();
  await waitFor(
    () => cardId() === null && search().value === "",
    "clearing the search left its card",
  );
  if (reduced) return;

  // A count chip shows only that kind; the name shows everything it reads.
  chip.click();
  await waitFor(
    () => cardId() === "kind:w1:p1:memory" && book("testing.md"),
    "Memory 4 never showed web-builder's memory",
  );
  check(!book("CLAUDE.md"), "the Memory chip shows instructions too");
  check(level() === "1", "a count chip left the reading room");
  // Pressing an agent goes up to All shelves, with what it reads beside.
  $('.town-library-tag-name[aria-label="web-builder: what it reads"]')!.click();
  await waitFor(
    () => cardId() === "what:w1:p1" && book("CLAUDE.md"),
    "web-builder's name never showed what it reads",
  );
  check(level() === "2", "pressing an agent's name did not go up");
  const load = card()!.querySelector(".memory-agent-load")?.textContent ?? "";
  check(/5\s*at start/.test(load), `load card says "${load}"`);
  check(/3\s*when needed/.test(load), `load card says "${load}"`);
  check(
    book("AGENTS.md")?.textContent?.includes("Hidden by another file"),
    "AGENTS.md does not read as hidden for Claude",
  );
  check(
    inCard(".memory-shelf", "reviewer")?.textContent?.includes(
      "leaves its home",
    ),
    "the refused shelf gives no reason",
  );
  check(
    book("release.md")?.classList.contains("is-stale"),
    "the 61-day-old note is not stale",
  );
  await fits("what it reads");

  // Read a book.
  book("testing.md")!.click();
  await waitFor(
    () => cardId() === "book" && content().includes("Browser tests need"),
    "the book never read",
  );
  check(
    shown(card()!.querySelector(".memory-book .memory-back")),
    "the book has no Back",
  );
  check(
    card()!
      .querySelector(".memory-book-readers")
      ?.textContent?.includes("web-builder"),
    "the book does not say who reads it",
  );
  await fits("book");

  // Edit and save.
  action("Edit")!.click();
  const area = await waitFor(
    () => card()!.querySelector<HTMLTextAreaElement>(".memory-text"),
    "Edit opened no editor",
  );
  type(area, "# Testing\n\nRun the browser lane before pushing.\n");
  action("Save")!.click();
  await waitFor(
    () =>
      inCard(".memory-notice", "Saved.") && content().includes("browser lane"),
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
    () => inCard(".memory-notice", "changed on the host"),
    "no conflict notice",
  );
  check(
    $<HTMLTextAreaElement>(".memory-text")?.value === "mine",
    "the conflict lost your text",
  );
  inCard(".memory-notice button", "Load latest")!.click();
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
    () => inCard(".memory-notice", "doesn't match your text"),
    "an uncertain save gave no reconcile notice",
  );
  check(
    $<HTMLTextAreaElement>(".memory-text")?.value === "lost [uncertain]",
    "the uncertain save lost your text",
  );
  action("Save")!.click();
  await waitFor(
    () => inCard(".memory-notice", "changed on the host"),
    "saving again after an uncertain save did not conflict",
  );
  inCard(".memory-notice button", "Load latest")!.click();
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
    () => cardId() === "what:w1:p1" && book("MEMORY.md") && !book("testing.md"),
    "the deleted book stayed, or its list never came back",
  );

  // A new note on Claude's memory shelf.
  card()!
    .querySelector<HTMLElement>(
      'button[aria-label^="Add a note"][aria-label$="web-app/memory"]',
    )!
    .click();
  const name = await waitFor(
    () => $<HTMLInputElement>('input[aria-label="Note name"]'),
    "+ opened no name",
  );
  type(name, "choices");
  type($<HTMLTextAreaElement>(".memory-text")!, "# Choices\n\nShip small.\n");
  check(
    inCard(".memory-editor", "Add it to MEMORY.md too"),
    "no hint that Claude needs the index",
  );
  action("Create")!.click();
  await waitFor(
    () => cardId() === "book" && content().includes("Ship small."),
    "the new note never opened",
  );
  await backFromBook("what:w1:p1");
  await waitFor(() => book("choices.md"), "the new note is not on its shelf");

  // Search what this agent reads (opening its list chose it as reader).
  check(
    $(".town-library-reader")?.textContent?.includes("web-builder"),
    "search is not scoped to web-builder",
  );
  type(search(), "release");
  const match = await waitFor(
    () =>
      (cardId() === "results" || undefined) &&
      $$(".memory-match", card()!).find((el) =>
        el
          .querySelector(".memory-book-name")
          ?.textContent?.startsWith("release.md:"),
      ),
    "search found nothing in release.md",
  );
  check(inCard(".memory-match", "MEMORY.md"), "search missed the index's line");
  check(
    !inCard(".memory-match", "old-hosting.md"),
    "search reached files this agent does not read",
  );
  match.click();
  await waitFor(
    () => content().includes("Tag only after"),
    "a match never opened",
  );
  await backFromBook("results");
  inCard(".memory-search-head button", "Back to shelves")!.click();
  await waitFor(() => cardId() === null, "clearing the search left its card");

  // Another agent, found by name in the search: a missing file to create,
  // and a first note.
  await findAgent("docs-writer");
  await waitFor(
    () => inCard(".memory-create", "Create AGENTS.md"),
    "no Create for a missing file",
  );
  check(
    !book("style.md") && !book("MEMORY.md"),
    "docs-writer sees web-app's shelves",
  );
  await fits("another reader");
  inCard(".memory-create", "Add the first note")!.click();
  type(
    await waitFor(
      () => $<HTMLInputElement>('input[aria-label="Note name"]'),
      "Add the first note opened no name",
    ),
    "first",
  );
  type($<HTMLTextAreaElement>(".memory-text")!, "# First\n\nHello.\n");
  action("Create")!.click();
  await waitFor(
    () => cardId() === "book" && content().includes("Hello."),
    "the first note in a missing folder never opened",
  );
  await backFromBook("what:p3");
  await waitFor(() => book("first.md"), "the first note is not on its shelf");

  // The new documented harness has its own project and user instructions.
  await findAgent("opencode");
  await waitFor(
    () =>
      card()
        ?.querySelector(".memory-agent-load")
        ?.textContent?.includes("opencode-builder"),
    "OpenCode reader never opened",
  );
  check(
    /2\s*at start/.test(
      card()!.querySelector(".memory-agent-load")!.textContent ?? "",
    ),
    "OpenCode instructions do not load at start",
  );
  check(
    $$(".memory-book-row", card()!).length === 2,
    "OpenCode lacks project and user AGENTS.md",
  );
  check(
    inCard(".memory-shelf", "OpenCode project instructions") &&
      inCard(".memory-shelf", "OpenCode user instructions"),
    "OpenCode shelves lack descriptions",
  );
  await fits("OpenCode reader");
  byText(".town-library-level", "Reading room")!.click();
  await waitFor(() => level() === "1", "Reading room never came back down");

  // The board is what agents made, by the chosen reader until cleared.
  $('.town-in-place-control[data-control="board"]')!.click();
  await waitFor(
    () =>
      cardId() === "made" &&
      inCard(".library-made-filter", "Made by opencode-builder"),
    "the board does not say it shows opencode-builder's",
  );
  inCard(".library-made-filter button", "Show everything")!.click();
  await waitFor(
    () => card()?.querySelector("[data-artefact-id]"),
    "the board never showed what agents made",
  );
  await fits("made by agents");

  // Past readers come from this host: one whose project is live, one
  // whose project is gone.
  byText(".town-library-bar button", "Past readers")!.click();
  await waitFor(() => inCard(".library-reader", "porter"), "no past readers");
  check(
    inCard(".library-reader", "archivist")?.textContent?.includes("(gone)"),
    "archivist's project does not read as gone",
  );
  check(
    !inCard(".library-reader", "porter")?.textContent?.includes("(gone)"),
    "porter's live project reads as gone",
  );
  inCard(".library-reader", "porter")!.click();
  await waitFor(
    () =>
      cardId() === "past:r-porter" && card()!.querySelector(".memory-shelf"),
    "porter's shelves never showed",
  );
  check(
    !card()!.querySelector(".library-past-gone"),
    "porter's live project says it is gone",
  );
  inCard(".memory-back", "Past readers")!.click();
  await waitFor(() => inCard(".library-reader", "archivist"), "no way back");
  inCard(".library-reader", "archivist")!.click();
  await waitFor(
    () => inCard(".library-past-gone", "Its project is gone"),
    "archivist's gone project gives no reason",
  );
  await fits("past reader");

  // A bookcase goes up to its floor; Reading room comes back down.
  // Town's frame budget: the inside layers are cached pictures, painted when
  // their facts change, never per frame as the camera flies between levels.
  const paints = (layer: string) =>
    Number($(`[data-layer="${layer}"]`)?.dataset.paints ?? 0);
  const roomPaints = paints("room");
  const floorPaints = paints("floors");
  check(roomPaints > 0, "the reading room was never painted");
  const bookcase = $('.town-in-place-control[data-control^="case-"]')!;
  bookcase.click();
  await waitFor(() => level() === "2", "a bookcase never went up");
  const here = $(".town-in-place-path [aria-current]")?.textContent ?? "";
  check(
    bookcase.getAttribute("aria-label")?.includes(here) ||
      bookcase.textContent?.includes(here),
    `the bookcase went up to "${here}"`,
  );
  byText(".town-library-level", "Reading room")!.click();
  await waitFor(() => level() === "1", "Reading room never came back down");
  // So do a bookcase's label and an agent at its table.
  const caseLabel = $(".town-library-case-label[data-up]")!;
  check(
    getComputedStyle(caseLabel).pointerEvents === "auto",
    "a bookcase's label cannot be pressed",
  );
  caseLabel.click();
  await waitFor(() => level() === "2", "a bookcase's label never went up");
  byText(".town-library-level", "Reading room")!.click();
  await waitFor(() => level() === "1", "Reading room never came back down");
  $('.town-in-place-control[data-control="seat-w1:p1"]')!.click();
  await waitFor(
    () => level() === "2" && cardId() === "what:w1:p1",
    "web-builder at its table never went up to what it reads",
  );
  byText(".town-library-level", "Reading room")!.click();
  await waitFor(() => level() === "1", "Reading room never came back down");

  // All shelves: every floor, and each shelf's card (inline on a laptop, a
  // sheet on a phone).
  byText(".town-library-level", "All shelves")!.click();
  await waitFor(() => level() === "2", "All shelves never went up");
  check(
    paints("room") === roomPaints && paints("floors") === floorPaints,
    `flying between levels painted the room ${paints("room") - roomPaints} and the floors ${paints("floors") - floorPaints} more times`,
  );
  const floors = $$('.town-in-place-control[data-control^="floor-"]');
  check(floors.length >= 2, `All shelves shows ${floors.length} floors`);
  floors[0]!.click();
  const shelf = await waitFor(
    () => $('.town-in-place-control[data-control^="shelf-"]'),
    "the framed floor has no shelves",
  );
  if (phone) {
    shelf.click();
    await waitFor(
      () =>
        cardId()?.startsWith("case:") && card()!.querySelector(".memory-shelf"),
      "a shelf never opened its sheet",
    );
    await fits("shelf");
  } else {
    await waitFor(
      () => $(".town-library-cards .memory-shelf"),
      "the floor's shelf cards never showed",
    );
    shelf.click();
    const id = shelf.dataset.control!.slice("shelf-".length);
    await waitFor(
      () => document.activeElement?.getAttribute("data-library-shelf") === id,
      "a shelf did not focus its card",
    );
  }

  // Escape steps out one layer at a time until Town is back.
  for (let step = 0; step < 6 && $(".town-in-place-chrome"); step++) {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await fixtureTime.advance(25);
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

/** Find an agent by name in the search, and open what it reads. */
async function findAgent(name: string) {
  type(search(), name);
  const found = await waitFor(
    () =>
      cardId() === "results" &&
      card()!.querySelector('[aria-label="Agents found"]')
        ? inCard(".library-reader", name)
        : undefined,
    `searching "${name}" never found the agent`,
  );
  found.click();
  await waitFor(
    () => cardId()?.startsWith("what:") && level() === "2",
    `choosing ${name} never went up to what it reads`,
  );
  // The search found the agent and ends; its card stays.
  await fixtureTime.advance(500);
  check(
    cardId()?.startsWith("what:") && search().value === "",
    `choosing ${name} left the search "${search().value}" on ${cardId()}`,
  );
}

/**
 * Many agents (the `=crowd` switch): the reading room seats what fits, the
 * tags stay below the house, and "+ N more" opens the search, where any
 * agent is found by name and opens what it reads.
 */
async function crowd() {
  flushSync(() => root.render(null));
  setMemoryFixtureForTests(true, false, false, true);
  requestLibrary({ connectionId: "memory-fixture" });
  root.render(<LibraryInPlaceFixture layout={libraryFixtureLayout()} />);
  await waitFor(() => level() === "1", "the crowded Library never opened");
  const more = await waitFor(
    () => byText(".town-library-tag[data-more] button", /^\+ \d+ more$/),
    "thirty-four readers have no + N more tag",
  );
  const seats = $$('.town-in-place-control[data-control^="seat-"]');
  const tags = $$(".town-library-tag:not(.is-note)");
  check(
    seats.length > 0 && seats.length <= 12 && tags.length === seats.length,
    `${seats.length} seats and ${tags.length} tags`,
  );
  const shownMore = Number(more.textContent!.match(/\d+/)![0]);
  check(
    seats.length + shownMore === 34,
    `${seats.length} seated and ${shownMore} more of 34 readers`,
  );
  const list = $(".town-library-tags")!;
  check(
    list.getBoundingClientRect().height <=
      parseFloat(getComputedStyle(list).maxHeight) + 1,
    "the readers' tags grow past the room below the house",
  );
  $('.town-in-place-control[data-control="more"]')!.click();
  await waitFor(() => cardId() === "more", "+ N more never opened the list");
  check(
    document.activeElement === search(),
    "+ N more did not ready the search",
  );
  check(
    inCard(".memory-hint", "find an agent"),
    "the full list does not say the search finds agents",
  );
  await findAgent("reader-27");
  check(cardId() === "what:c27", `reader-27 opened ${cardId()}`);
}

run()
  .catch((error) => failures.push(`${label}: ${String(error)}`))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify(failures.slice(0, 30)),
    }),
  );
