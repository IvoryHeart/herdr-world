// World's Library: who reads here, the books they start with, and a desk to
// read one at. It only reads: World's Library in the browser is where files
// are changed.
import { View, div, image, svg } from "gpui-kit";
import { Input, InputState, TextView, h_flex, v_flex } from "gpui-base";
import { checking, props, window } from "herdr";
import {
  KINDS,
  browse,
  library,
  lsReply,
  memoryReply,
  shelvesOf,
  sizeText,
} from "./model.js";
import { lookFor } from "./look.js";
import { C, notice, openInWorld, span, strip, world } from "./world.js";
import { demoLibrary, demoText } from "./demo.js";

const POLL_MS = 60_000;
/** A read cut off by a layout change never ends; then start another. */
const GIVE_UP_MS = 45_000;
const TICK_MS = 5_000;
const art = (name) => `mods/world-library/${name}.svg`;
const SPINES = 26;
const READERS = 8;
const BOOKS = 10;
const PANEL = "#1b1511";
const CARD = "#241c17";

export default class Library extends View {
  init(_props, cx) {
    this.problem = { kind: "loading", detail: "" };
    this.shelves = [];
    this.connection = null;
    this.view = null;
    this.project = null;
    this.book = null;
    this.page = null;
    this.all = {};
    this.example = false;
    this.busySince = 0;
    this.readAt = 0;
    this.search = InputState.new({ placeholder: "Find a book" });
    this.search.on("change", (_event, cx) => cx.notify());
    if (checking() || props()?.example) this.showExample();
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => {
      if (Date.now() - this.readAt > POLL_MS) this.read(cx);
    });
    this.read(cx);
  }

  read(cx) {
    if (
      Date.now() - this.busySince < GIVE_UP_MS ||
      this.example ||
      window()?.visible === false
    )
      return;
    this.busySince = Date.now();
    cx.spawn(async (cx) => {
      try {
        const failed = await this.catalogue();
        if (failed && !this.example) {
          this.view = null;
          this.problem = failed;
        }
      } finally {
        this.busySince = 0;
        this.readAt = Date.now();
        cx.notify();
      }
    });
  }

  /** Reads the chosen host's books; answers what stopped it, if anything. */
  async catalogue() {
    const hosts = await world(["ls", "--json"], lsReply);
    if (hosts.problem) return hosts.problem;
    this.shelves = shelvesOf(hosts.reply.result);
    const shelf =
      this.shelves.find((one) => one.connection === this.connection) ??
      this.shelves[0];
    if (!shelf)
      return { kind: "refused", detail: "World has no host to read from." };
    const books = await world(
      [
        "memory",
        "list",
        "--connection",
        shelf.connection,
        "--generation",
        String(shelf.generation),
      ],
      memoryReply,
    );
    if (books.problem) return books.problem;
    // Another host may have been chosen while this one was read.
    if (
      this.example ||
      (this.connection ?? shelf.connection) !== shelf.connection
    )
      return null;
    this.connection = shelf.connection;
    this.shelf = shelf;
    this.view = library(books.reply.result, shelf);
    this.problem = null;
    return null;
  }

  showExample() {
    const { shelves, view } = demoLibrary(Date.now());
    this.example = true;
    this.shelves = shelves;
    this.connection = shelves[0].connection;
    this.view = view;
    this.problem = null;
    this.project = null;
    const first = view.cases[1].books[0];
    this.book = first;
    this.page = { text: demoText(first.id) };
  }

  choose(shelf, cx) {
    if (this.connection === shelf.connection) return;
    this.connection = shelf.connection;
    this.view = null;
    this.problem = { kind: "loading", detail: "" };
    this.project = null;
    this.book = null;
    this.page = null;
    this.busySince = 0;
    this.read(cx);
    cx.notify();
  }

  /** World reads one file, only when someone opens it. */
  open(book, cx) {
    this.book = book;
    this.page = null;
    cx.notify();
    if (this.example) {
      this.page = { text: demoText(book.id) };
      return;
    }
    const { connection, generation } = this.shelf;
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
      if (this.book !== book) return;
      this.page = reply
        ? { text: reply.result.content }
        : { error: problem.detail || "World could not read this file." };
      cx.notify();
    });
  }

  // ── Drawing ─────────────────────────────────────────────────────────

  render() {
    const page = v_flex().size_full().bg("#17120e").text_color(C.text);
    page.child(this.band());
    if (this.example)
      page.child(
        strip("An example. None of this is yours.", "Close", (cx) => {
          this.example = false;
          this.connection = null;
          this.view = null;
          this.book = null;
          this.page = null;
          this.problem = { kind: "loading", detail: "" };
          this.read(cx);
          cx.notify();
        }),
      );
    if (!this.view)
      return page
        .when(this.shelves.length > 1, (el) => el.child(this.desk([])))
        .child(
          div()
            .flex_1()
            .min_h(0)
            .child(
              notice(this.problem, {
                again: (cx) => this.read(cx),
                example: (cx) => {
                  this.showExample();
                  cx.notify();
                },
              }),
            ),
        );
    const shown = browse(this.view, {
      project: this.project,
      query: this.search.value(),
    });
    return page
      .child(this.desk(this.view.tables))
      .child(
        h_flex()
          .flex_1()
          .min_h(0)
          .items_stretch()
          .child(this.readingRoom(shown.tables))
          .child(this.stacks(shown.cases))
          .child(this.lectern()),
      );
  }

  /** The hall: windows, bookcases and lamps, with the brass plate. */
  band() {
    return div()
      .relative()
      .flex_none()
      .w_full()
      .h(120)
      .overflow_hidden()
      .bg("#2a2430")
      .border_b(3)
      .border_color(C.outline)
      .child(
        h_flex()
          .absolute()
          .left(0)
          .top(0)
          .children(
            [0, 1, 2].map(() => image(art("band")).flex_none().w(1104).h(120)),
          ),
      )
      .child(
        h_flex()
          .absolute()
          .left(0)
          .right(0)
          .bottom(8)
          .justify_center()
          .child(
            div()
              .px(16)
              .py(3)
              .bg("#ffe08a")
              .border(2)
              .border_color("#5a4210")
              .text_color("#2a1a04")
              .text_size(15)
              .font_semibold()
              .child("LIBRARY"),
          ),
      );
  }

  /** The circulation desk: find a book, pick a host and a project. */
  desk(tables) {
    const chip = (id, label, on, click) =>
      div()
        .id(id)
        .flex_none()
        .px(10)
        .py(4)
        .rounded(12)
        .cursor_pointer()
        .border(1)
        .border_color(on ? C.gold : "#4a3d33")
        .bg(on ? "#4a3a12" : CARD)
        .text_size(12)
        .text_color(on ? C.gold : C.dim)
        .hover((s) => s.text_color(C.cream))
        .on_click((_event, cx) => click(cx))
        .child(label);
    const many = this.shelves.length > 1;
    return h_flex()
      .flex_none()
      .w_full()
      .flex_wrap()
      .items_center()
      .gap(8)
      .px(16)
      .py(10)
      .bg("#231b26")
      .border_b(3)
      .border_color(C.brass)
      .child(
        div()
          .w(240)
          .flex_none()
          .px(10)
          .py(5)
          .rounded(6)
          .bg("#0f0c0a")
          .border(1)
          .border_color(C.brass)
          .text_size(13)
          .child(Input.new(this.search).w_full()),
      )
      .when(many, (el) =>
        el.children(
          this.shelves.map((one) =>
            chip(
              `host-${one.connection}`,
              one.label,
              one.connection === this.connection,
              (cx) => this.choose(one, cx),
            ),
          ),
        ),
      )
      .when(many && tables.length > 0, (el) =>
        el.child(div().w(1).h(18).bg("#4a3d33")),
      )
      .when(tables.length > 0, (el) =>
        el
          .child(
            chip("project-all", "All projects", !this.project, (cx) => {
              this.project = null;
              cx.notify();
            }),
          )
          .children(
            tables.map((one) =>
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
          ),
      );
  }

  /** A column that scrolls on its own; `share` is its part of the width. */
  column(id, share, title, note, rows) {
    const inside = v_flex()
      .id(id)
      .size_full()
      .overflow_y_scrollbar()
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
    return div()
      .flex_none()
      .w(share)
      .h_full()
      .min_h(0)
      .bg(PANEL)
      .border_r(1)
      .border_color("#3a2f2b")
      .child(inside);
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
      .tooltip(
        Object.entries(KINDS)
          .map(([kind, { label }]) => `${label} ${one.counts?.[kind] ?? 0}`)
          .join(" · "),
      )
      .child(person(one.look))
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
        ? `changed ${span(Date.now() - book.modifiedAt)} ago`
        : null,
      book.old ? "not touched for a month" : null,
    ].filter(Boolean);
    const page = this.page;
    return side.child(
      v_flex()
        .flex_1()
        .min_h(0)
        .rounded(3)
        .bg(C.paper)
        .border(3)
        .border_color("#7a3b2e")
        .shadow_md()
        .text_color(C.ink)
        .child(
          h_flex()
            .flex_none()
            .px(20)
            .pt(16)
            .pb(10)
            .gap(10)
            .items_start()
            .border_b(1)
            .border_color(C.paperDim)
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
                    .text_color(C.inkDim)
                    .child(book.folder),
                )
                .child(
                  div()
                    .pt(2)
                    .text_size(12)
                    .text_color(C.inkDim)
                    .child(facts.join(" · ")),
                ),
            )
            .when(!this.example, (el) =>
              el.child(
                div()
                  .id("edit")
                  .flex_none()
                  .px(8)
                  .py(4)
                  .rounded(3)
                  .cursor_pointer()
                  .text_size(12)
                  .text_color("#7a4f00")
                  .hover((s) => s.bg(C.paperDim))
                  .tooltip("Open this file in World, in your browser")
                  .on_click((_event, cx) =>
                    openInWorld(
                      ["library", book.id, "--connection", this.connection],
                      cx,
                    ),
                  )
                  .child("Open in World"),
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
            .child(
              page?.text
                ? TextView.markdown(`text-${book.id}`, page.text)
                    .raw_html(false)
                    .selectable(true)
                : div()
                    .text_color(C.inkDim)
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

const quiet = (words) => div().text_size(13).text_color(C.dim).child(words);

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

/** A reader's head and shoulders, the same person as in the Office. */
function person(key) {
  const { skin, hair, shirt, style } = lookFor(key);
  const layer = (part, colour) =>
    svg(art(`p-sit${style}-${part}`))
      .absolute()
      .left(0)
      .top(0)
      .w(28)
      .h(40)
      .text_color(colour);
  return div()
    .relative()
    .flex_none()
    .w(28)
    .h(28)
    .overflow_hidden()
    .child(layer("skin", skin))
    .child(layer("shirt", shirt))
    .when(style !== 2, (el) => el.child(layer("hair", hair)))
    .child(
      image(art(`p-sit${style}-line`))
        .absolute()
        .left(0)
        .top(0)
        .w(28)
        .h(40),
    );
}
