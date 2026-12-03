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
import { memoryFixtureTouch, setMemoryFixtureForTests } from "./memoryFixture";

/*
 * Town's Library opened in place (#1593) against its synthetic host (the
 * `?memoryFixture` switch): live search with its glow and results card, the
 * reading room and a project floor, what an agent reads, a book's edit, save,
 * conflict and delete, a new note, the first note in a missing memory
 * folder, Made by agents, To fix, past readers and stepping out, on a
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

/** The open card: beside its object on a laptop, a bottom sheet on a phone. */
const card = () => $(phone ? ".town-in-place-sheet" : ".town-in-place-card");
const cardId = () => card()?.dataset.card ?? null;
const inCard = (selector: string, text: string | RegExp) =>
  card() ? byText(selector, text, card()!) : undefined;
/** A file's row in What it reads, by the start of its name. */
const file = (name: string, within: ParentNode | null = card()) =>
  within
    ? $$(".library-file", within).find((row) =>
        row.querySelector(".library-file-name")?.textContent?.startsWith(name),
      )
    : undefined;
const group = (title: string) =>
  card()?.querySelector<HTMLElement>(`section[aria-label="${title}"]`) ?? null;
const content = () =>
  card()?.querySelector(".memory-content")?.textContent ?? "";
const action = (name: string | RegExp) =>
  inCard(".memory-book .memory-actions button", name);
const search = () =>
  $<HTMLInputElement>('.town-library-bar input[type="search"]')!;
const level = () => $(".town-in-place-chrome")?.dataset.level ?? null;
const here = () => $(".town-in-place-path [aria-current]")?.textContent ?? "";
const control = (id: string) =>
  $(`.town-in-place-control[data-control="${id}"]`);
const totals = () =>
  card()?.querySelector(".library-totals")?.textContent ?? "";

/** Step down to the reading room by the path. */
async function down() {
  const step = byText(".town-in-place-path li button", /^Library$/);
  if (!step)
    throw new Error(
      `the path has no Library: ${$(".town-in-place-path")?.textContent}`,
    );
  step.click();
  await waitFor(() => level() === "1", "the path never came down");
}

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
  // Opening from another view goes to the agent's floor with what it reads
  // beside, search ready.
  await waitFor(
    () => level() === "2" && cardId() === "what:w1:p1" && file("CLAUDE.md"),
    "web-builder's floor and what it reads never showed",
  );
  check(here() === "web-app", `web-builder's floor is "${here()}"`);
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
  check(
    search().placeholder ===
      (phone
        ? "Search files, agents, made things"
        : "Search files, agents and what they made"),
    `search says "${search().placeholder}"`,
  );
  const toFix = byText(".town-library-bar button", "To fix");
  check(
    toFix && /To fix\s*\d+/.test(toFix.textContent ?? ""),
    "the bar has no To fix with its count",
  );
  check(
    Boolean(byText(".town-library-bar button", "Made by agents")) === phone,
    "Made by agents is in the bar on a laptop, or missing on a phone",
  );

  // The chosen agent: a lit nameplate (none on a phone) and dimmed cases.
  check(
    phone
      ? !$(".town-in-place-label[data-look^=plate]")
      : $(".town-in-place-label[data-look='plate chosen']")?.textContent ===
          "web-builder",
    "the chosen agent's nameplate is not lit, or a phone has nameplates",
  );
  check($(".town-library-dim"), "the other books are not dimmed");
  check(
    $('.town-library-mark[data-mark="read"]'),
    "the chosen agent's books are not marked",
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

  // Pressing the agent at its table shows what it reads: totals, groups and
  // each file's state.
  control("seat-w1:p1")!.click();
  await waitFor(
    () => cardId() === "what:w1:p1" && file("CLAUDE.md"),
    "web-builder at its table never showed what it reads",
  );
  check(/5\s*at start/.test(totals()), `totals say "${totals()}"`);
  check(/3\s*when needed/.test(totals()), `totals say "${totals()}"`);
  check(
    file("AGENTS.md")?.textContent?.includes("Hidden"),
    "AGENTS.md does not read as hidden for Claude",
  );
  check(
    file("reviewer")
      ?.querySelector<HTMLElement>(".library-file-name")
      ?.title.includes("leaves its home"),
    "the refused shelf gives no reason",
  );
  check(
    file("release.md")?.querySelector(".library-age[data-old]"),
    "the 61-day-old note is not old",
  );
  check(group("From Yours"), "What it reads has no From Yours");
  await fits("what it reads");

  // Read a book.
  file("testing.md")!.querySelector<HTMLElement>(".library-file-open")!.click();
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
    () => cardId() === "what:w1:p1" && file("MEMORY.md") && !file("testing.md"),
    "the deleted book stayed, or its list never came back",
  );

  // A new note on Claude's memory shelf.
  group("Memory")!.querySelector<HTMLElement>("button.library-add")!.click();
  const name = await waitFor(
    () => $<HTMLInputElement>('input[aria-label="Note name"]'),
    "+ Add a note opened no name",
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
  await waitFor(() => file("choices.md"), "the new note is not on its shelf");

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

  // Another agent, found by name in the search, on its own floor: a missing
  // file to create, and a first note in a missing folder.
  await findAgent("docs-writer");
  check(here() === "docs-site", `docs-writer's floor is "${here()}"`);
  const missing = await waitFor(
    () => file("AGENTS.md", group("Instructions")),
    "docs-writer has no AGENTS.md row",
  );
  check(
    missing.textContent?.includes("No file yet") &&
      byText("button", "Create", missing),
    "the missing AGENTS.md has no Create",
  );
  check(
    !file("style.md") && !file("MEMORY.md"),
    "docs-writer sees web-app's shelves",
  );
  check(
    $$(".town-in-place-control[data-control^='shelf-']").length >= 2,
    "docs-site's floor has no bookcase per source",
  );
  await fits("another reader");
  byText("button", "Create", group("Memory")!)!.click();
  type(
    await waitFor(
      () => $<HTMLInputElement>('input[aria-label="Note name"]'),
      "Create in a missing folder opened no name",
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
  await waitFor(() => file("first.md"), "the first note is not on its shelf");

  // The new documented harness has its own project and user instructions.
  await findAgent("opencode");
  await waitFor(
    () => cardId() === "what:p5" && file("AGENTS.md"),
    "OpenCode reader never opened",
  );
  check(
    /2\s*at start/.test(totals()),
    `OpenCode instructions do not load at start: "${totals()}"`,
  );
  check(
    $$(".library-file", card()!).length === 2,
    "OpenCode lacks project and user AGENTS.md",
  );
  check(
    group("From Yours")
      ?.querySelector(".library-file")
      ?.textContent?.includes("AGENTS.md") &&
      file("AGENTS.md", group("Instructions")),
    "OpenCode's user and project instructions are not grouped",
  );
  await fits("OpenCode reader");
  await down();

  // The board is what agents made, by the chosen reader until cleared; a
  // phone has no board, only the bar's Made by agents.
  if (phone) byText(".town-library-bar button", "Made by agents")!.click();
  else {
    check(
      byText(".town-in-place-label", /^Made by agents\s*\d+ · newest/),
      "the board's plaque does not say how many and how new",
    );
    control("board")!.click();
  }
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

  // The reading room: Yours and the projects, each a plaque over its case.
  const plaques = $$(".town-in-place-label[data-look='plaque']")
    .map((one) => one.querySelector("b")?.textContent)
    .filter((one) => one !== "Made by agents");
  check(
    plaques[0] === "Yours" && plaques.includes("web-app"),
    `the reading room's plaques read ${plaques.join(", ")}`,
  );
  check(
    !$(".town-library-tag, .town-library-level, .town-library-refresh"),
    "the reading room still has v2's tags, level buttons or refresh",
  );

  // A bookcase (or its plaque) goes up to its floor; the path comes back.
  // Town's frame budget: the inside is a cached picture, painted when its
  // facts change, never per frame as the camera flies between levels.
  const paints = () => Number($('[data-layer="room"]')?.dataset.paints ?? 0);
  const roomPaints = paints();
  check(roomPaints > 0, "the reading room was never painted");
  const bookcase = control("case-project:w1")!;
  const plaque = $(".town-in-place-label[data-label='plaque-project:w1']")!;
  const caseBox = bookcase.getBoundingClientRect();
  const plaqueBox = plaque.getBoundingClientRect();
  check(
    plaqueBox.top >= caseBox.top - 1 && plaqueBox.bottom <= caseBox.bottom + 1,
    "a bookcase's plaque cannot be pressed",
  );
  bookcase.click();
  await waitFor(() => level() === "2", "a bookcase never went up");
  check(here() === "web-app", `the bookcase went up to "${here()}"`);
  await waitFor(() => cardId() === "files", "the floor's files never showed");
  await fits("floor files");
  check(
    paints() - roomPaints <= 1,
    `going up painted the inside ${paints() - roomPaints} times`,
  );
  // One bookcase per source; pressing one shows its card.
  const shelves = $$(".town-in-place-control[data-control^='shelf-']");
  check(shelves.length >= 3, `web-app's floor has ${shelves.length} cases`);
  shelves[0]!.click();
  await waitFor(
    () =>
      cardId()?.startsWith("case:") && card()!.querySelector(".memory-shelf"),
    "a shelf never opened its card",
  );
  await fits("shelf");
  // The path's menu switches floor.
  const floors = $<HTMLSelectElement>(".town-library-floors")!;
  const other = [...floors.options].find((one) => one.text === "docs-site")!;
  floors.value = other.value;
  floors.dispatchEvent(new Event("change", { bubbles: true }));
  await waitFor(() => here() === "docs-site", "the floor menu never switched");
  await down();
  check(
    paints() - roomPaints <= 3,
    `three moves painted the inside ${paints() - roomPaints} times`,
  );

  // To fix: what changes what the agents start with; a line marks its file
  // on its floor.
  byText(".town-library-bar button", "To fix")!.click();
  await waitFor(() => cardId() === "fix", "To fix never opened");
  const rows = $$(".library-fix-row", card()!);
  check(
    rows.length ===
      Number(
        byText(".town-library-bar button", "To fix")!.querySelector(
          ".town-library-count",
        )!.textContent,
      ),
    `To fix lists ${rows.length} lines, not its count`,
  );
  check(
    inCard(".memory-hint", "Each line names the agents it affects"),
    "To fix does not say what it lists",
  );
  await fits("to fix");
  const hidden = rows.find((row) => row.dataset.fix === "hidden")!;
  hidden.querySelector<HTMLElement>(".library-fix-open")!.click();
  await waitFor(
    () =>
      level() === "2" &&
      cardId() === "fix" &&
      $('.town-library-mark[data-mark="fix"]'),
    "a To fix line never marked its file on its floor",
  );

  // Escape steps out one layer at a time until Town is back.
  for (let step = 0; step < 6 && $(".town-in-place-chrome"); step++) {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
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
  await tick(500);
  check(
    cardId()?.startsWith("what:") && search().value === "",
    `choosing ${name} left the search "${search().value}" on ${cardId()}`,
  );
}

/**
 * Many agents (the `=crowd` switch): each table seats two, "+N more" opens
 * everyone reading here with search ready and the past readers last, and
 * any agent is found by name and opens what it reads.
 */
async function crowd() {
  flushSync(() => root.render(null));
  setMemoryFixtureForTests(true, false, false, true);
  requestLibrary({ connectionId: "memory-fixture" });
  root.render(<LibraryInPlaceFixture layout={libraryFixtureLayout()} />);
  await waitFor(() => level() === "1", "the crowded Library never opened");
  await waitFor(
    () => $('.town-in-place-control[data-control^="more-"]'),
    "thirty-four readers have no +N more",
  );
  const seats = $$('.town-in-place-control[data-control^="seat-"]');
  const plates = $$('.town-in-place-control[data-control^="more-"]');
  const more = plates.reduce(
    (sum, plate) => sum + Number(plate.textContent!.match(/\d+/)![0]),
    0,
  );
  check(
    plates.every((plate) => /^\+\d+ more$/.test(plate.textContent ?? "")),
    `a plate reads "${plates[0]?.textContent}"`,
  );
  check(
    seats.length + more === 34,
    `${seats.length} seated and ${more} more of 34 readers`,
  );
  plates[0]!.click();
  await waitFor(() => cardId() === "more", "+N more never opened the list");
  check(
    document.activeElement === search(),
    "+N more did not ready the search",
  );
  check(
    inCard(".memory-hint", "find an agent"),
    "the full list does not say the search finds agents",
  );

  // Past readers come last, from this host: one whose project is live, one
  // whose project is gone.
  const past = await waitFor(
    () => card()?.querySelector('section[aria-label="Past readers"]'),
    "the list has no past readers",
  );
  check(
    !past.nextElementSibling ||
      past.nextElementSibling.getAttribute("aria-label") === "Not read here",
    "past readers are not at the end of the list",
  );
  check(
    byText(".library-reader", "archivist", past)?.textContent?.includes(
      "(gone)",
    ),
    "archivist's project does not read as gone",
  );
  check(
    !byText(".library-reader", "porter", past)?.textContent?.includes("(gone)"),
    "porter's live project reads as gone",
  );
  byText(".library-reader", "porter", past)!.click();
  await waitFor(
    () =>
      cardId() === "past:r-porter" && card()!.querySelector(".memory-shelf"),
    "porter's shelves never showed",
  );
  check(
    !card()!.querySelector(".library-past-gone"),
    "porter's live project says it is gone",
  );
  inCard(".memory-back", "Everyone reading here")!.click();
  await waitFor(() => cardId() === "more", "no way back to the list");
  byText(
    ".library-reader",
    "archivist",
    card()!.querySelector('section[aria-label="Past readers"]')!,
  )!.click();
  await waitFor(
    () => inCard(".library-past-gone", "Its project is gone"),
    "archivist's gone project gives no reason",
  );
  await fits("past reader");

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
