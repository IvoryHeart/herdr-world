// World's Library: who reads here, the books they start with, and a desk to
// read one at. It only reads: World's Library in the browser is where files
// are changed.
import { div, image, svg } from "gpui-kit";
import { InputState, TextView, h_flex, v_flex } from "gpui-base";
import { theme } from "herdr";
import { clock } from "./clock.js";
import { C, span } from "./colours.js";
import { demoText } from "./demo.js";
import { LS } from "./facts.js";
import { feed, got, pull, source, state } from "./feeds.js";
import {
  Measured,
  NARROW,
  art,
  chip,
  counter,
  hall,
  link,
  person,
  quiet,
  searchBox,
} from "./kit.js";
import {
  KINDS,
  browse,
  library,
  memoryReply,
  shelvesOf,
  sizeText,
} from "./library-model.js";
import { openAgent } from "./desks.js";
import { scrolled } from "./play/scrolls.js";
import { world } from "./world.js";

const SPINES = 26;
const READERS = 8;
const BOOKS = 10;
const PANEL = "#1b1511";
const CARD = "#241c17";
const feeds = new Map();
/** One host's books, by its connection and generation. */
function booksOf({ connection, generation }) {
  const key = `${connection} ${generation}`;
  if (!feeds.has(key))
    feeds.set(
      key,
      feed(
        [
          "memory",
          "list",
          "--connection",
          connection,
          "--generation",
          String(generation),
        ],
        60_000,
        memoryReply,
      ),
    );
  return feeds.get(key);
}

export class Library extends Measured {
  constructor() {
    super();
    this.connection = null;
    this.from = source();
    this.clear();
    this.search = InputState.new({ placeholder: "Find a book" });
    this.search.on("change", (_event, cx) => cx.notify());
  }

  clear() {
    this.project = null;
    this.book = null;
    /** The shelf the open book is from: its host and generation. */
    this.home = null;
    this.page = null;
    this.all = {};
  }

  /** A book is one World's, on one host as it was read: else it is put back. */
  tick(cx) {
    const { reply } = got(LS);
    const away = this.from !== source();
    const lost =
      this.home &&
      reply &&
      !this.shelves().some(
        (one) =>
          one.connection === this.home.connection &&
          one.generation === this.home.generation,
      );
    if (!away && !lost) return;
    if (away) this.connection = null;
    this.from = source();
    this.clear();
    cx.notify();
  }

  shelves() {
    const { reply } = got(LS);
    return reply ? shelvesOf(reply.result) : [];
  }

  /** The chosen host's shelf, else the busiest one's. */
  shelf(shelves = this.shelves()) {
    return (
      shelves.find((one) => one.connection === this.connection) ?? shelves[0]
    );
  }

  feeds() {
    const shelf = this.shelf();
    return shelf ? [LS, booksOf(shelf)] : [LS];
  }

  choose(shelf, cx) {
    this.connection = shelf.connection;
    this.clear();
    pull(cx, this.feeds());
    cx.notify();
  }

  /** World reads one file, only when someone opens it. */
  open(book, cx) {
    const { connection, generation } = this.shelf();
    // The shelf stays the chosen one while its book is open.
    this.connection = connection;
    this.home = { connection, generation };
    this.book = book;
    this.page = null;
    cx.notify();
    if (state.example) {
      this.page = { text: demoText(book.id) };
      return;
    }
    const { from } = this;
    cx.spawn(async (cx) => {
      const { reply, problem } = await world(
        [
          "memory",
          "read",
          "--connection",
          connection,
          "--generation",
          String(generation),
          "--source",
          book.source,
          "--path",
          book.path,
        ],
        (one) => typeof one.result?.content === "string",
      );
      if (this.book !== book || this.from !== from || from !== source()) return;
      this.page = reply
        ? { text: reply.result.content }
        : { error: problem.detail || "World could not read this file." };
      cx.notify();
    });
  }

  // ── Drawing ─────────────────────────────────────────────────────────

  render() {
    const shelves = this.shelves();
    const shelf = this.shelf(shelves);
    return hall(
      {
        name: "LIBRARY",
        place: "library",
        wall: ["band-library", 368, 40],
        needs: shelf ? [LS, booksOf(shelf)] : [LS],
        feeds: this.feeds(),
      },
      (_hosts, books) => {
        if (!books) return quiet("World has no host to read from.");
        this.view = library(books.result, shelf);
        const shown = browse(this.view, {
          project: this.project,
          query: this.search.value(),
        });
        return v_flex()
          .size_full()
          .child(this.desk(shelves, shelf, this.view.tables))
          .child(
            this.measured(div().flex_1().min_h(0).w_full()).child(
              this.width < NARROW ? this.folio(shown) : this.rooms(shown),
            ),
          );
      },
    );
  }

  rooms({ tables, cases }) {
    return h_flex()
      .size_full()
      .items_stretch()
      .child(this.readingRoom(tables))
      .child(this.stacks(cases))
      .child(this.lectern());
  }

  /** A narrow library: the readers over the stacks, or the open book. */
  folio({ tables, cases }) {
    if (!this.book)
      return v_flex()
        .size_full()
        .child(this.readingRoom(tables))
        .child(this.stacks(cases));
    return v_flex()
      .size_full()
      .child(
        link("shelve", "Back to the shelves", (cx) => {
          this.book = null;
          this.home = null;
          this.page = null;
          cx.notify();
        }),
      )
      .child(div().flex_1().min_h(0).w_full().child(this.lectern()));
  }

  /** The circulation desk: find a book, pick a host and a project. */
  desk(shelves, shelf, tables) {
    const many = shelves.length > 1;
    const bar = () => div().w(1).h(18).bg("#4a3d33");
    return counter(
      searchBox(this.search, 240),
      ...(many
        ? shelves.map((one) =>
            chip(`host-${one.connection}`, one.label, one === shelf, (cx) =>
              this.choose(one, cx),
            ),
          )
        : []),
      many && tables.length > 0 && bar(),
      ...(tables.length
        ? [
            chip("project-all", "All projects", !this.project, (cx) => {
              this.project = null;
              cx.notify();
            }),
            ...tables.map((one) =>
              chip(
                `project-${one.id}`,
                `${one.name} ${one.readers.length}`,
                this.project === one.id,
                (cx) => {
                  this.project = one.id;
                  cx.notify();
                },
              ),
            ),
          ]
        : []),
    );
  }

  /** A column that scrolls on its own; `share` is its part of the width. */
  column(id, share, title, note, rows) {
    const inside = scrolled(
      v_flex().id(id).size_full().overflow_y_scrollbar(),
      id,
    )
      .p(16)
      .gap(12)
      .child(
        h_flex()
          .flex_none()
          .gap(8)
          .items_baseline()
          .child(div().text_size(15).font_semibold().child(title))
          .child(div().text_size(12).text_color(C.dim).child(note)),
      )
      .children(rows);
    const box =
      this.width < NARROW
        ? div().flex_1().w_full().border_b(1)
        : div().flex_none().w(share).h_full().border_r(1);
    return box.min_h(0).bg(PANEL).border_color("#3a2f2b").child(inside);
  }

  readingRoom(tables) {
    const readers = tables.reduce((sum, one) => sum + one.readers.length, 0);
    return this.column(
      "reading-room",
      "27%",
      "Reading room",
      `${readers} ${readers === 1 ? "reader" : "readers"} now`,
      tables.length
        ? tables.map((one) => this.table(one))
        : [quiet("No agent World can read for is here.")],
    );
  }

  /** One project's table: a lamp each, and what every reader starts with. */
  table(one) {
    const lamps = [1, 2, 3, 4, 6].findLast(
      (count) => count <= one.readers.length,
    );
    return v_flex()
      .flex_none()
      .gap(6)
      .p(12)
      .rounded(6)
      .bg(CARD)
      .border(1)
      .border_color("#4a3d33")
      .child(div().text_size(13).font_semibold().truncate().child(one.name))
      .child(
        image(art(`table${lamps}`))
          .w((60 + lamps * 14) * 2)
          .max_w_full()
          .h(52),
      )
      .children(
        this.folded(`table-${one.id}`, one.readers, READERS).map((reader) =>
          this.reader(reader),
        ),
      )
      .when(one.readers.length > READERS, (el) =>
        el.child(this.more(`table-${one.id}`, one.readers.length)),
      );
  }

  /** A long list's first rows, until someone asks for all of them. */
  folded(key, rows, count) {
    return this.all[key] ? rows : rows.slice(0, count);
  }

  more(key, count) {
    const open = Boolean(this.all[key]);
    return div()
      .id(`more-${key}`)
      .px(12)
      .py(6)
      .cursor_pointer()
      .text_size(12)
      .text_color(C.gold)
      .hover((s) => s.text_color(C.cream))
      .on_click((_event, cx) => {
        this.all = { ...this.all, [key]: !open };
        cx.notify();
      })
      .child(open ? "Show fewer" : `Show all ${count}`);
  }

  visit(one, cx) {
    if (state.example) return;
    const { connection } = this.shelf();
    openAgent((a) => a.connection === connection && a.pane === one.id, cx);
  }

  reader(one) {
    const count = (kind) =>
      h_flex()
        .gap(3)
        .items_center()
        .child(div().w(8).h(8).rounded(2).bg(KINDS[kind].colour))
        .child(
          div()
            .text_size(12)
            .text_color(C.dim)
            .child(String(one.counts?.[kind] ?? 0)),
        );
    return h_flex()
      .id(`reader-${one.id}`)
      .gap(8)
      .items_center()
      .cursor_pointer()
      .rounded(3)
      .hover((s) => s.bg(C.woodDark))
      .tooltip(
        `${Object.entries(KINDS)
          .map(([kind, { label }]) => `${label} ${one.counts?.[kind] ?? 0}`)
          .join(" · ")}\nClick to open its terminal`,
      )
      .on_click((_event, cx) => this.visit(one, cx))
      .child(person(one, "sit", 14))
      .child(div().flex_1().min_w(0).truncate().text_size(13).child(one.name))
      .child(count("instructions"))
      .child(count("rules"))
      .child(count("memory"));
  }

  stacks(cases) {
    const books = cases.reduce((sum, one) => sum + one.books.length, 0);
    return this.column(
      "stacks",
      "33%",
      "Stacks",
      `${books} ${books === 1 ? "book" : "books"}${this.view.truncated ? ", not all of them" : ""}`,
      cases.length
        ? cases.map((one) => this.bookcase(one))
        : [
            quiet(
              this.search.value()
                ? "No book by that name."
                : "These shelves are empty.",
            ),
          ],
    );
  }

  /** A bookcase: its spines on the top shelf, then each book by name. */
  bookcase(one) {
    const spines = one.books.slice(0, SPINES);
    return v_flex()
      .flex_none()
      .rounded(4)
      .overflow_hidden()
      .border(3)
      .border_color(C.wood)
      .bg("#2a201c")
      .child(
        h_flex()
          .px(12)
          .py(6)
          .gap(8)
          .items_baseline()
          .bg(C.wood)
          .child(
            div()
              .min_w(0)
              .truncate()
              .text_size(13)
              .font_semibold()
              .text_color(C.cream)
              .child(one.name),
          )
          .child(
            div()
              .flex_none()
              .text_size(12)
              .text_color(C.dim)
              .child(
                `${one.books.length} ${one.books.length === 1 ? "book" : "books"}`,
              ),
          ),
      )
      .child(
        h_flex()
          .h(44)
          .px(10)
          .gap(2)
          .items_end()
          .overflow_hidden()
          .border_b(4)
          .border_color(C.woodLight)
          .children(
            spines.map((book) => spine(book, this.book?.id === book.id)),
          ),
      )
      .children(
        this.folded(`case-${one.key}`, one.books, BOOKS).map((book) =>
          this.row(one.key, book),
        ),
      )
      .when(one.books.length > BOOKS, (el) =>
        el.child(this.more(`case-${one.key}`, one.books.length)),
      );
  }

  row(shelf, book) {
    const on = this.book?.id === book.id;
    return h_flex()
      .id(`book-${shelf}-${book.id}`)
      .px(12)
      .py(7)
      .gap(8)
      .items_center()
      .cursor_pointer()
      .bg(on ? "#4a3a12" : "#2a201c")
      .hover((s) => s.bg(on ? "#4a3a12" : "#382b24"))
      .on_click((_event, cx) => this.open(book, cx))
      .child(
        div()
          .w(8)
          .h(8)
          .flex_none()
          .rounded(2)
          .bg(KINDS[book.kind]?.colour ?? C.wood),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(13)
          .text_color(on ? C.gold : C.text)
          .child(book.name),
      )
      .child(
        div()
          .flex_none()
          .text_size(12)
          .text_color(C.dim)
          .child(
            book.refused
              ? "cannot be read"
              : `${book.readers} ${book.readers === 1 ? "reader" : "readers"}`,
          ),
      );
  }

  /** The desk by the window, with one open book. */
  lectern() {
    const book = this.book;
    const side = v_flex()
      .flex_1()
      .min_w(0)
      .min_h(0)
      .h_full()
      .p(16)
      .bg("#2a1f18");
    if (!book)
      return side
        .items_center()
        .justify_center()
        .child(
          div()
            .text_size(13)
            .text_color(C.dim)
            .child("Take a book from the stacks to read it here."),
        );
    const facts = [
      KINDS[book.kind]?.label,
      sizeText(book.size),
      book.modifiedAt
        ? `changed ${span(clock.now() - book.modifiedAt)} ago`
        : null,
      book.old ? "not touched for a month" : null,
    ].filter(Boolean);
    const page = this.page;
    // Markdown is always written in the app's own light or dark colours, so
    // the paper is too.
    const { surface, border, foreground, muted } = theme();
    return side.child(
      v_flex()
        .flex_1()
        .min_h(0)
        .rounded(3)
        .bg(surface)
        .border(3)
        .border_color("#7a3b2e")
        .shadow_md()
        .text_color(foreground)
        .child(
          h_flex()
            .flex_none()
            .px(20)
            .pt(16)
            .pb(10)
            .gap(10)
            .items_start()
            .border_b(1)
            .border_color(border)
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .child(
                  div()
                    .truncate()
                    .text_size(17)
                    .font_semibold()
                    .child(book.name),
                )
                .child(
                  div()
                    .truncate()
                    .text_size(12)
                    .text_color(muted)
                    .child(book.folder),
                )
                .child(
                  div()
                    .pt(2)
                    .text_size(12)
                    .text_color(muted)
                    .child(facts.join(" · ")),
                ),
            ),
        )
        .child(
          div()
            .id(`page-${book.id}`)
            .flex_1()
            .min_h(0)
            .overflow_y_scrollbar()
            .px(20)
            .py(14)
            .text_size(13)
            .text_color(foreground)
            .child(
              page?.text
                ? TextView.markdown(`text-${book.id}`, page.text)
                    .raw_html(false)
                    .selectable(true)
                : div()
                    .text_color(muted)
                    .child(
                      page
                        ? (page.error ?? "This file is empty.")
                        : "Fetching the book…",
                    ),
            ),
        ),
    );
  }
}

function spine(book, on) {
  const height = 24 + (book.name.length % 4) * 4;
  return div()
    .relative()
    .flex_none()
    .w(10)
    .h(height + (on ? 4 : 0))
    .child(
      svg(art("book"))
        .absolute()
        .left(0)
        .top(0)
        .w(10)
        .h(height)
        .text_color(on ? C.brass : (KINDS[book.kind]?.colour ?? C.wood)),
    )
    .child(image(art("book-line")).absolute().left(0).top(0).w(10).h(height));
}
