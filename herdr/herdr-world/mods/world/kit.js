// What several buildings are drawn from: Town's pixels, people, and the wall
// and notices every building has.
import { div, image, svg } from "gpui-kit";
import { Input, h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import { clock } from "./clock.js";
import { C, span } from "./colours.js";
import { LS } from "./facts.js";
import { got, pull, setExample, state } from "./feeds.js";
import { lookOf } from "./look.js";
import {
  canStart,
  notice,
  openInWorld,
  start,
  startYourself,
  starting,
  strip,
} from "./world.js";
import { scrolled } from "./play/scrolls.js";

export const art = (name) => `mods/world/art/${name}.svg`;
/** One of Town's pixels is this many of the window's. */
export const S = 2;
export const pixel = (name, w, h, scale = S) =>
  image(art(name))
    .flex_none()
    .w(w * scale)
    .h(h * scale);
export const at = (el, x, y) => el.absolute().left(x).top(y);

/** Below this a building folds: what stood side by side goes on top. */
export const NARROW = 700;
/** A place that draws by its width, in the pixels it draws with. */
export class Measured {
  /** Its width until the app has told it. */
  first = 1200;
  told = null;

  /** The app tells a size with its zoom in it, and draws without. */
  get width() {
    return this.told === null
      ? this.first
      : this.told / (settings()?.zoom || 1);
  }

  measured(el) {
    return el.on_size_change((size, cx) => {
      if (Math.abs(size.width - this.told) < 8) return;
      this.told = size.width;
      cx.notify();
    });
  }
}

/** A floor or wall, repeated across the widest window. */
export const across = (name, w, h, times = 3, scale = S) =>
  h_flex()
    .flex_none()
    .w(w * scale * times)
    .children(Array.from({ length: times }, () => pixel(name, w, h, scale)));

/** One person: Town's sprite, tinted with their skin, hair and clothes. */
export function person({ look, identity }, pose = "sit", height = 20) {
  const { skin, hair, shirt, pants, style } = lookOf(look, identity);
  const layer = (part, colour) =>
    svg(art(`p-${pose}${style}-${part}`))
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
    .h(height * S)
    .overflow_hidden()
    .child(layer("skin", skin))
    .child(layer("shirt", shirt))
    .when(style !== 2, (el) => el.child(layer("hair", hair)))
    .when(pose === "stand", (el) => el.child(layer("pants", pants)))
    .child(at(pixel(`p-${pose}${style}-line`, 14, 20), 0, 0));
}

/** The brass plate with a building's name. */
const sign = (name) =>
  div()
    .px(16)
    .py(3)
    .bg("#ffe08a")
    .border(2)
    .border_color("#5a4210")
    .text_color("#2a1a04")
    .text_size(15)
    .font_semibold()
    .child(name);

/** The way to World's settings for a place, by World's name for it. */
export const settingsLink = (place) =>
  div()
    .id(`settings-${place}`)
    .px(10)
    .py(4)
    .rounded(3)
    .cursor_pointer()
    .bg("#17120ecc")
    .text_size(12)
    .text_color(C.cream)
    .hover((s) => s.bg(C.wood).text_color(C.gold))
    .tooltip("Open World's settings for this place in your browser")
    .on_click((_event, cx) => {
      if (!state.example) openInWorld(["settings", place], cx);
    })
    .child("Settings");

/**
 * A building's inside: its wall with its name, then what `body` draws once
 * every feed in `needs` has an answer; else what is wrong and what to do.
 */
export function hall(
  { name, place, wall, needs, ground = "#17120e", feeds },
  body,
) {
  const [picture, w, h] = wall;
  const page = v_flex()
    .size_full()
    .bg(ground)
    .text_color(C.text)
    .child(
      div()
        .relative()
        .flex_none()
        .w_full()
        .h(h * 3)
        .overflow_hidden()
        .border_b(3)
        .border_color(C.outline)
        .child(at(across(picture, w, h, 3, 3), 0, 0))
        .child(
          h_flex()
            .absolute()
            .left(0)
            .right(0)
            .bottom(10)
            .justify_center()
            .child(sign(name)),
        )
        .child(settingsLink(place).absolute().right(14).bottom(12)),
    );
  return framed(page, { needs, feeds }, body);
}

/** Whether the piece being drawn is nested in the Town; drawing is synchronous. */
export const drawing = { nested: false };

/**
 * The strips and notices over `page`, then `body` inside what is left. A
 * piece `nested` in the Town leaves the example and "old" strips to it, so
 * the window says each once, with one Start World button.
 */
export function framed(page, { needs, feeds, nested = drawing.nested }, body) {
  const records = needs.map(got);
  if (!nested && records.some((one) => one.reply && example(one)))
    page.child(
      strip("An example. None of this is yours.", "Close", (cx) => {
        setExample(false);
        pull(cx, feeds);
        cx.notify();
      }),
    );
  // The town reads World most often, so a building whose own read is slower
  // is marked as old as soon as the town's read finds World stopped.
  const ls = got(LS);
  const late =
    records.find((one) => one.late) ??
    (ls.late && records.every((one) => one.reply) ? ls : null);
  if (late && !nested) {
    const ago = clock.now() - late.readAt;
    const text = `World stopped answering ${ago < 60_000 ? "just now" : `${span(ago)} ago`}. This is what it last said.`;
    page.child(
      canStart()
        ? strip(text, starting() ? "Starting…" : "Start World", (cx) =>
            start(cx, (cx) => pull(cx, feeds, true)),
          )
        : strip(`${text} ${startYourself()}`),
    );
  }
  // A World too old for the town is too old for every building.
  const wrong =
    ls.problem?.kind === "outdated" ? ls : records.find((one) => !one.reply);
  return page.child(
    div()
      .flex_1()
      .min_h(0)
      .w_full()
      .child(
        wrong
          ? notice(wrong.problem, {
              again: (cx) => pull(cx, feeds, true),
              example: (cx) => {
                setExample(true);
                cx.notify();
              },
            })
          : body(...records.map((one) => one.reply)),
      ),
  );
}
const example = (record) => record.readAt === 0;

/**
 * What `framed` draws from these reads, as one string: a piece that redraws
 * only when what it draws changed still redraws when its frame does.
 */
export function frameOf(needs) {
  const now = clock.now();
  return JSON.stringify([
    starting(),
    canStart(),
    ...[...needs.map(got), got(LS)].map((one) => [
      Boolean(one.reply),
      example(one),
      one.late ? Math.floor((now - one.readAt) / 60_000) : null,
      one.problem ?? null,
    ]),
  ]);
}

export const quiet = (words) =>
  div().text_size(13).text_color(C.dim).child(words);

/** Something to choose from a row; the chosen one is gold. */
/** Where to type a search; the app draws its hint in its own colours. */
export const searchBox = (input, width) =>
  div()
    .w(width)
    .flex_none()
    .px(10)
    .py(5)
    .rounded(6)
    .bg(theme().surface)
    .border(1)
    .border_color(C.brass)
    .text_size(13)
    .text_color(theme().foreground)
    .child(Input.new(input).w_full());

export function chip(id, label, on, click) {
  return div()
    .id(id)
    .flex_none()
    .px(10)
    .py(4)
    .rounded(12)
    .cursor_pointer()
    .border(1)
    .border_color(on ? C.gold : "#4a3d33")
    .bg(on ? "#4a3a12" : "#241c17")
    .text_size(12)
    .text_color(on ? C.gold : C.dim)
    .hover((s) => s.text_color(C.cream))
    .on_click((_event, cx) => click(cx))
    .child(label);
}

/** The counter under a building's wall: search, choices, a line of facts. */
export const counter = (...items) =>
  h_flex()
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
    .children(items.filter(Boolean));

export function link(id, label, click) {
  return div()
    .id(id)
    .flex_none()
    .px(10)
    .py(6)
    .cursor_pointer()
    .text_size(12)
    .text_color(C.gold)
    .hover((s) => s.text_color(C.cream))
    .on_click((_event, cx) => click(cx))
    .child(label);
}

/** The scrolling floor of a building. */
export const floor = (id, rows) =>
  scrolled(v_flex().id(id).size_full().overflow_y_scrollbar(), id)
    .p(16)
    .gap(14)
    .children(rows.filter(Boolean));

export const heading = (title, note) =>
  h_flex()
    .flex_none()
    .gap(8)
    .items_baseline()
    .child(div().text_size(15).font_semibold().child(title))
    .when(Boolean(note), (el) =>
      el.child(div().text_size(12).text_color(C.dim).child(note)),
    );

export const dot = (colour, size = 10) =>
  div()
    .flex_none()
    .w(size)
    .h(size)
    .rounded(size / 2)
    .bg(colour);

/** A bar filled to `percent`, with a mark where even use would be. */
export function gauge(percent, colour, mark = null, width = 200) {
  const share = (value) => (Math.max(0, Math.min(100, value)) / 100) * width;
  return div()
    .relative()
    .flex_none()
    .w(width)
    .h(12)
    .rounded(2)
    .overflow_hidden()
    .bg("#00000066")
    .child(
      at(div(), 0, 0)
        .w(share(percent ?? 0))
        .h(12)
        .bg(colour),
    )
    .when(mark !== null, (el) =>
      el.child(at(div(), share(mark), 0).w(2).h(12).bg(C.cream)),
    );
}
