import { clock } from "../testing/installTestClock";
import { openLayerCount } from "../../layerStack";
import type { TownPlaceKey } from "./townPlaces";
import {
  TOWN_IN_PLACE_FADE_MS as FADE,
  TOWN_IN_PLACE_GROW_MS as GROW,
} from "../spatial/inPlace";
import { townPhoneControlsBand } from "./townInPlaceCloseOn";

/**
 * The window each place's building opens (PlaceWindow's `name`), or null for
 * a place that opens in place instead (Apartments, town-apartments-blocks;
 * the warehouse, town-warehouse-inside; the harbour, town-shipyard-pier;
 * the University, agent-university; the observatory at its Limits,
 * town-observatory-inside; the Library's reading hall, town-library-inside).
 */
const WINDOWS: Record<TownPlaceKey, string | null> = {
  post: "needs-you",
  library: null,
  apartments: null,
  observatory: null,
  warehouse: null,
  shipyard: null,
  university: null,
};

type Box = { x0: number; y0: number; x1: number; y1: number };

/**
 * Town's places in a real renderer (#1170): a press on each building itself,
 * away from its sign, opens that place's window, and every window is the
 * same frame. On a desktop it is a centred modal of one size over dimmed
 * Town; on a phone a sheet from the bottom that keeps a strip of Town above
 * it. Hovering a building lights its sign, and Escape closes the window.
 * Apartments, the observatory and the warehouse open in place instead,
 * from their building and sign (Apartments and the observatory also from the
 * town center's Buildings ring), and Escape steps out, closing a docked card
 * first.
 * `disconnect` then signs GitHub out: the warehouse building opens
 * Integrations, in the same frame.
 */
export async function checkTownPlaces(
  host: HTMLElement,
  check: (condition: boolean, message: string) => void,
  waitFor: (condition: () => boolean, message: string) => Promise<void>,
  phone: boolean,
  disconnect: () => Promise<void>,
) {
  const town = () => window.__HERDR_TOWN_RENDERER__!;
  const canvas = host.querySelector<HTMLElement>(".town-canvas-host")!;
  await waitFor(
    () => Object.keys(town().layout?.places ?? {}).length > 0,
    "the renderer reported no place buildings",
  );
  const keys = Object.keys(town().layout!.places) as TownPlaceKey[];
  check(
    keys.includes("post") && keys.includes("warehouse"),
    `Town has no post office or warehouse building: ${keys.join(", ")}`,
  );
  // A phone stands every civic building a desktop does (#1351).
  check(
    ["library", "observatory", "apartments", "university"].every((key) =>
      keys.includes(key as TownPlaceKey),
    ),
    `${phone ? "a phone's" : "a desktop"} Town lacks a place building: ${keys.join(", ")}`,
  );

  const rect = () => canvas.getBoundingClientRect();
  if (phone) {
    // At home, the post office's full sign stands over its own house, on
    // screen and clear of the town center beside it (#1351).
    const sign = host
      .querySelector<HTMLElement>('[data-town-place="post"]')!
      .getBoundingClientRect();
    const view = rect();
    const { zoom, camera, layout } = town();
    // The town center stands two tiles of lawn right of the post office.
    const centerLeft =
      view.left +
      (layout!.places.post!.x1 + 2 * 16 - camera.x) * zoom +
      view.width / 2;
    check(
      sign.left >= view.left &&
        sign.right <= view.right &&
        sign.top >= view.top,
      `a phone's post office sign is off screen at home: ${JSON.stringify(sign)}`,
    );
    check(
      sign.right <= centerLeft,
      `a phone's post office sign covers the town center: ${sign.right} > ${centerLeft}`,
    );
  }

  // The library's and the observatory's signs keep their screen size, and
  // filled in they are wider than the lawn between them at a phone's zoom:
  // neither covers the other, at home or zoomed out (#1351).
  const civicApart = async (when: string) => {
    const sign = (key: TownPlaceKey) =>
      host.querySelector<HTMLElement>(`[data-town-place="${key}"]`);
    await waitFor(
      () =>
        sign("observatory")?.querySelector(".town-observatory-dials") != null &&
        !sign("library")?.hasAttribute("data-quiet"),
      "the observatory or library sign never filled in",
    );
    const apart = (a: DOMRect, b: DOMRect) =>
      a.right <= b.left ||
      b.right <= a.left ||
      a.bottom <= b.top ||
      b.bottom <= a.top;
    const library = sign("library")!.getBoundingClientRect();
    const others = [
      ["observatory", sign("observatory")!],
      ["town center", host.querySelector<HTMLElement>(".town-center-sign")!],
    ] as const;
    for (const [name, other] of others) {
      const box = other.getBoundingClientRect();
      check(
        apart(library, box),
        `a phone's library and ${name} signs overlap ${when}: ${JSON.stringify([library, box])}`,
      );
    }
    // The University stands between the town center and the library: its
    // sign covers neither, nor the observatory's (agent-university D2).
    const university = sign("university")!.getBoundingClientRect();
    for (const [name, other] of [
      ...others,
      ["library", sign("library")!],
    ] as const) {
      const box = other.getBoundingClientRect();
      check(
        apart(university, box),
        `a phone's University and ${name} signs overlap ${when}: ${JSON.stringify([university, box])}`,
      );
    }
    if (when === "at home")
      check(
        university.height >= 44,
        `a phone's University sign is under 44 px at home: ${university.height}`,
      );
  };
  if (phone) await civicApart("at home");

  // Zoom all the way out, so every building is on screen at once.
  const zoomOut = async () => {
    for (let step = 0; step < 40; step += 1) {
      const before = town().zoom;
      const box = rect();
      canvas.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY: 400,
          clientX: box.left + box.width / 2,
          clientY: box.top + box.height / 2,
        }),
      );
      const drawn = town().frames;
      await waitFor(
        () => town().frames > drawn || town().zoom !== before,
        "the wheel did not redraw Town",
      );
      await waitFor(() => !town().flying, "the camera kept flying");
      if (Math.abs(town().zoom - before) < 1e-4) break;
    }
  };
  await zoomOut();

  if (phone) await civicApart("zoomed out");

  const signs = () =>
    [...host.querySelectorAll<HTMLElement>("[data-town-place]")].map((sign) =>
      sign.getBoundingClientRect(),
    );
  /** A point on the building, on screen, under none of the place signs. */
  const pointOn = (box: Box) => {
    const { zoom, camera } = town();
    const view = rect();
    const covered = signs();
    for (const fy of [0.5, 0.7, 0.3, 0.85, 0.15])
      for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const wx = box.x0 + (box.x1 - box.x0) * fx;
        const wy = box.y0 + (box.y1 - box.y0) * fy;
        const clientX = view.left + (wx - camera.x) * zoom + view.width / 2;
        const clientY = view.top + (wy - camera.y) * zoom + view.height / 2;
        if (
          clientX < view.left + 4 ||
          clientY < view.top + 4 ||
          clientX > view.right - 4 ||
          clientY > view.bottom - 4
        )
          continue;
        if (
          covered.some(
            (sign) =>
              clientX >= sign.left &&
              clientX <= sign.right &&
              clientY >= sign.top &&
              clientY <= sign.bottom,
          )
        )
          continue;
        return { clientX, clientY };
      }
    return null;
  };
  const pointer = (
    type: string,
    at: { clientX: number; clientY: number },
    held = type === "pointerdown",
  ) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 71,
        pointerType: phone ? "touch" : "mouse",
        isPrimary: true,
        button: type === "pointermove" ? -1 : 0,
        buttons: held ? 1 : 0,
        ...at,
      }),
    );

  /**
   * A phone's Town is taller than its screen even zoomed out: a drag from a
   * building on screen (which pans; nothing lifts from it) brings the next.
   */
  const bringIntoView = async (box: Box) => {
    for (let attempt = 0; attempt < 4 && !pointOn(box); attempt += 1) {
      const from = keys
        .map((key) => pointOn(town().layout!.places[key]!))
        .find((point) => point !== null);
      if (!from) return;
      const { zoom, camera } = town();
      const view = rect();
      const target = {
        x:
          view.left +
          ((box.x0 + box.x1) / 2 - camera.x) * zoom +
          view.width / 2,
        y:
          view.top +
          ((box.y0 + box.y1) / 2 - camera.y) * zoom +
          view.height / 2,
      };
      // Move the target to the middle, as far as the drag can reach on screen.
      const clamp = (value: number, low: number, high: number) =>
        Math.min(high, Math.max(low, value));
      const to = {
        clientX: clamp(
          from.clientX + view.left + view.width / 2 - target.x,
          view.left + 4,
          view.right - 4,
        ),
        clientY: clamp(
          from.clientY + view.top + view.height / 2 - target.y,
          view.top + 4,
          view.bottom - 4,
        ),
      };
      await drag(from, to);
    }
  };
  /** A drag on Town from one screen point to another: it pans. */
  const drag = async (
    from: { clientX: number; clientY: number },
    to: { clientX: number; clientY: number },
  ) => {
    pointer("pointerdown", from);
    for (let step = 1; step <= 8; step += 1)
      pointer(
        "pointermove",
        {
          clientX: from.clientX + ((to.clientX - from.clientX) * step) / 8,
          clientY: from.clientY + ((to.clientY - from.clientY) * step) / 8,
        },
        true,
      );
    pointer("pointerup", to);
    // A pan clamped at the town's edge draws nothing new.
    await clock.advance(250);
    await waitFor(() => !town().flying, "the camera kept flying");
  };

  const frames: { key: string; box: DOMRect }[] = [];
  /** Hovers (on a desktop) and presses the building, away from its sign. */
  const pressBuilding = async (key: TownPlaceKey) => {
    // Two presses within the double-tap window and distance zoom instead of
    // opening; zoomed out on a phone, neighbouring buildings are that close.
    await clock.advance(400);
    await bringIntoView(town().layout!.places[key]!);
    const at = pointOn(town().layout!.places[key]!);
    check(at !== null, `the ${key} building is not on screen to press`);
    if (!at) return false;
    if (!phone) {
      pointer("pointermove", at);
      await waitFor(
        () =>
          host.querySelector(
            `[data-town-place="${key}"][data-place-hovered]`,
          ) !== null,
        `hovering the ${key} building did not light its sign`,
      );
    }
    pointer("pointerdown", at);
    pointer("pointerup", at);
    return true;
  };
  const leave = () => {
    if (!phone)
      pointer("pointermove", {
        clientX: rect().left + 2,
        clientY: rect().top + 2,
      });
  };
  /**
   * The building's one Close (PlaceClose), at its expanded view's top right:
   * within 24 px of its top, or inside a window's header row.
   */
  const closeOf = (
    key: TownPlaceKey,
    label: string,
    view: HTMLElement,
    head?: HTMLElement,
    /** On the open building instead (`onBuilding`). */
    building = false,
  ) => {
    const close = view.querySelector<HTMLButtonElement>(
      ":scope > .place-close, :scope > .place-window-head > .place-close",
    );
    check(close !== null, `the ${key} building has no Close`);
    if (!close) return null;
    check(
      close.getAttribute("aria-label") === label &&
        close.getAttribute("title") === label,
      `the ${key} building's Close is named "${close.getAttribute("aria-label")}", not "${label}"`,
    );
    const at = close.getBoundingClientRect();
    const frame = view.getBoundingClientRect();
    const row = head?.getBoundingClientRect();
    const least = phone ? 44 : 30;
    check(
      at.width >= least && at.height >= least,
      `the ${key} building's Close is not a ${least} px button: ${JSON.stringify(at)}`,
    );
    if (building) return close;
    check(
      frame.right - at.right <= 24 &&
        (row
          ? row.top - frame.top <= 24 &&
            at.top >= row.top - 0.5 &&
            at.bottom <= row.bottom + 0.5
          : at.top - frame.top <= 24) &&
        at.top >= 0 &&
        at.right <= innerWidth,
      `the ${key} building's Close is not at its top right: ${JSON.stringify([frame, at])}`,
    );
    return close;
  };
  /** In-place buildings whose Close was checked with their corner off screen. */
  const clamped: TownPlaceKey[] = [];
  /** Places whose Close was checked with the corner below the bottom edge. */
  const lowered: TownPlaceKey[] = [];
  const notLowered: string[] = [];
  /**
   * A building open in place stands its Close at itself (#1791, #1802):
   * just outside its drawn top-right corner (6 px right of the wall, level
   * with the roof; else 6 px above the corner), so it covers none of the
   * building's signs, boards or controls; with neither spot on screen or
   * clear, on the visible edge nearest that corner (12 px in, above a
   * phone's floating controls), right of the wall where it can, and beside
   * the location path, the zoom controls or a desktop's views when it would
   * cover them. A press at its centre hits it. Returns whether the corner's
   * spots were off screen.
   */
  const onBuilding = (
    key: TownPlaceKey,
    close: HTMLElement,
    view: HTMLElement,
  ) => {
    const outline = host.querySelector<HTMLElement>(
      ".town-in-place .town-in-place-building",
    );
    check(outline !== null, `the open ${key} building has no outline`);
    if (!outline) return false;
    const b = outline.getBoundingClientRect();
    const at = close.getBoundingClientRect();
    const size = at.width;
    const screen = view.getBoundingClientRect();
    // A calc() with the safe area, resolved as the placement resolves it.
    const band = townPhoneControlsBand(view);
    check(
      !phone || band >= 76,
      `a phone's floating controls take no band at the bottom: ${band}`,
    );
    const edge = {
      left: screen.left + 12,
      right: screen.right - 12,
      top: screen.top + 12,
      bottom: screen.bottom - band - 12,
    };
    const near = (a: number, b: number) => Math.abs(a - b) <= 1;
    const clear = [
      view.querySelector(".town-in-place-path"),
      host.querySelector(".town-zoom"),
      document.querySelector(".zen-dock"),
    ]
      .map((element) => element?.getBoundingClientRect())
      .filter((box): box is DOMRect => !!box?.width);
    const covers = (left: number, top: number, box: DOMRect, gap = 6) =>
      left < box.right + gap - 0.5 &&
      left + size > box.left - gap + 0.5 &&
      top < box.bottom + gap - 0.5 &&
      top + size > box.top - gap + 0.5;
    const shown = (left: number, top: number) =>
      left >= edge.left - 0.5 &&
      left + size <= edge.right + 0.5 &&
      top >= edge.top - 0.5 &&
      top + size <= edge.bottom + 0.5 &&
      !clear.some((box) => covers(left, top, box));
    const spots = [
      { left: b.right + 6, top: b.top },
      { left: b.right - size, top: b.top - 6 - size },
    ];
    const spot = spots.find(({ left, top }) => shown(left, top));
    const where = JSON.stringify({ building: b, close: at, edge });
    if (spot)
      check(
        near(at.left, spot.left) &&
          near(at.top, spot.top) &&
          !covers(at.left, at.top, b, 0),
        `the ${key} building's Close is not just outside its top-right corner: ${where}`,
      );
    else {
      // Just clear of the path or the zoom controls, beside it on one side.
      const besideX = clear.some(
        (box) => near(at.right, box.left - 6) || near(at.left, box.right + 6),
      );
      const besideY = clear.some(
        (box) => near(at.top, box.bottom + 6) || near(at.bottom, box.top - 6),
      );
      const left = Math.min(
        edge.right - size,
        Math.max(edge.left, b.right + 6),
      );
      const top = Math.min(edge.bottom - size, Math.max(edge.top, b.top));
      check(
        (near(at.left, left) || besideX) &&
          (near(at.top, top) || besideY) &&
          shown(at.left, at.top),
        `the ${key} building's Close is not on the visible edge nearest its top-right corner: ${where}`,
      );
    }
    const hit = document.elementFromPoint(
      at.left + at.width / 2,
      at.top + at.height / 2,
    );
    check(
      hit !== null && (hit === close || close.contains(hit)),
      `a press on the ${key} building's Close hits ${hit?.className}, not the Close`,
    );
    return !spot;
  };
  const press = async (
    key: TownPlaceKey,
    name: string | null,
    by: "close" | "escape" = "close",
  ) => {
    if (!(await pressBuilding(key))) return;
    if (name === null) {
      await inPlace(key, by);
      return;
    }
    const selector = `.modal.place-window[data-place-window="${name}"]`;
    const frame = () => document.querySelector<HTMLElement>(selector);
    await waitFor(
      () => frame() !== null,
      `a press on the ${key} building opened no ${name} window`,
    );
    const win = frame()!;
    check(
      document.querySelectorAll(".modal.place-window").length === 1,
      `the ${key} building opened more than one window`,
    );
    check(
      host.querySelector("[data-place-hovered]") === null,
      `the ${key} sign stayed lit under its window`,
    );
    const backdrop = win.parentElement!;
    // Measured where the opening motion ends, whatever the frame rate.
    for (const animation of backdrop.getAnimations({ subtree: true }))
      if (animation.effect?.getComputedTiming().endTime !== Infinity)
        animation.finish();
    check(
      backdrop.classList.contains("place-window-backdrop") &&
        getComputedStyle(backdrop).backgroundColor !== "rgba(0, 0, 0, 0)",
      `the ${key} window does not dim Town behind it`,
    );
    check(
      win.getAttribute("role") === "dialog" &&
        win.getAttribute("aria-modal") === "true",
      `the ${key} window is not a modal dialog`,
    );
    const head = win.querySelector<HTMLElement>(":scope > .place-window-head");
    check(
      head !== null && head.querySelector("h2") !== null,
      `the ${key} window lacks the shared header`,
    );
    const close = closeOf(
      key,
      `Close ${win.getAttribute("aria-label")}`,
      win,
      head ?? undefined,
    );
    const body = win.querySelector<HTMLElement>(":scope > .place-window-body");
    check(
      body !== null && getComputedStyle(body).overflowY === "auto",
      `the ${key} window's content does not scroll inside it`,
    );
    const box = win.getBoundingClientRect();
    frames.push({ key: name, box });
    if (phone)
      check(
        Math.abs(box.bottom - innerHeight) <= 1 &&
          Math.abs(box.width - innerWidth) <= 1 &&
          box.top >= 60,
        `the ${key} window is not a sheet over a strip of Town: ${JSON.stringify(box)}`,
      );
    else
      check(
        Math.abs(box.left + box.width / 2 - innerWidth / 2) <= 2 &&
          Math.abs(box.top + box.height / 2 - innerHeight / 2) <= 2 &&
          box.width < innerWidth &&
          box.height < innerHeight,
        `the ${key} window is not centred over Town: ${JSON.stringify(box)}`,
      );
    // A window that mounts through a feature host joins the layer stack an
    // effect after it shows; a person's Escape always comes later than that.
    await waitFor(
      () => openLayerCount() === 1,
      `the ${key} window is not on the layer stack`,
    );
    if (by === "close") close?.click();
    else
      (document.activeElement ?? win).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    await waitFor(
      () => frame() === null,
      `${by === "close" ? "Close" : "Escape"} left the ${key} window open`,
    );
    leave();
  };
  /**
   * The University's Hiring hall reads in keyboard order: its agents' name
   * tags, + New agent, then Set up agents, which shows a floor for every
   * harness World publishes as installed on the host, bottom up in World's
   * order, and the rest in the Other harnesses band (agent-university D3,
   * D13). The fixture publishes Claude, Codex, Pi and the made-up Zephyr
   * installed, and Oh My Pi and Kimi Code not installed.
   */
  /**
   * The open University leaves its Close and Town's zoom controls clear of
   * its controls, signs and art (#1802): the Close stands off the drawn
   * building and covers no in-place control or label nor the University's
   * sign; the zoom controls cover none of them; and, when the whole
   * building shows (`whole`), every control lies in the area the floating
   * controls leave free and a press at its centre reaches it.
   */
  const universityClear = async (what: string, whole: boolean) => {
    const close = host.querySelector<HTMLElement>(
      ".town-in-place-chrome > .place-close",
    );
    const outline = host.querySelector<HTMLElement>(
      ".town-in-place .town-in-place-building",
    );
    const zoom = host.querySelector<HTMLElement>(".town-zoom");
    check(
      close !== null && outline !== null && zoom !== null,
      `the University ${what} has no Close, outline or zoom controls`,
    );
    if (!close || !outline || !zoom) return;
    await waitFor(
      () => close.dataset.onBuilding !== undefined,
      `the University's Close was not placed ${what}`,
    );
    const overlap = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 0.5 &&
      a.right > b.left + 0.5 &&
      a.top < b.bottom - 0.5 &&
      a.bottom > b.top + 0.5;
    const at = close.getBoundingClientRect();
    const rail = zoom.getBoundingClientRect();
    const building = outline.getBoundingClientRect();
    const screen = rect();
    const name = (element: Element) =>
      (element as HTMLElement).dataset.control ?? element.className;
    const items = [
      ...host.querySelectorAll(
        ".town-in-place .town-in-place-control, .town-in-place .town-in-place-label",
      ),
    ].filter((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    });
    const sign = host.querySelector('[data-town-place="university"]');
    check(
      !overlap(at, building),
      `the University's Close covers the building ${what}: ${JSON.stringify([at, building])}`,
    );
    const covered = [...items, ...(sign ? [sign] : [])].filter((element) =>
      overlap(at, element.getBoundingClientRect()),
    );
    check(
      covered.length === 0,
      `the University's Close covers ${covered.map(name).join(", ")} ${what}`,
    );
    const railed = items.filter((element) =>
      overlap(rail, element.getBoundingClientRect()),
    );
    check(
      railed.length === 0 && !overlap(rail, building),
      `Town's zoom controls cover the University's ${railed.map(name).join(", ") || "building"} ${what}`,
    );
    if (!whole) return;
    const bottom = screen.bottom - townPhoneControlsBand(host);
    // Left of the zoom controls where they stand on the right edge; on a
    // phone, tucked into the top-right corner, off them (`railed`).
    const right = rail.height > rail.width ? rail.left : screen.right;
    const hidden = items.filter((element) => {
      if (!(element as HTMLElement).dataset.control) return false;
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return (
        box.left < screen.left ||
        box.right > right ||
        box.top < screen.top ||
        box.bottom > bottom ||
        !hit ||
        !(hit === element || element.contains(hit))
      );
    });
    check(
      hidden.length === 0,
      `the University's ${hidden.map(name).join(", ")} is not fully shown and pressable ${what}`,
    );
  };
  const university = async (settle: (what: string) => Promise<void>) => {
    // The Close's measures move the camera once (it keeps room for the
    // zoom controls): let it settle there.
    await settle("into the University again");
    await universityClear("at its hall", true);
    const controls = () =>
      [
        ...host.querySelectorAll<HTMLElement>(
          ".town-in-place .town-in-place-control",
        ),
      ].map((control) => control.dataset.control ?? "");
    const hall = controls();
    const at = (id: string) => hall.indexOf(id);
    check(
      at("new") >= 0 && at("up") > at("new"),
      `the University's hall controls are out of order: ${hall.join(", ")}`,
    );
    check(
      hall.every((id, index) => !id.startsWith("tag:") || index < at("new")),
      `a University name tag follows + New agent: ${hall.join(", ")}`,
    );
    const setUp = host.querySelector<HTMLButtonElement>(
      '.town-in-place .town-in-place-control[data-control="up"]',
    )!;
    check(
      setUp.getAttribute("aria-label") === "Set up agents" &&
        setUp.textContent === (phone ? "Set up" : "Set up agents"),
      `the University's call to action reads "${setUp.textContent}"`,
    );
    setUp.click();
    await waitFor(
      () =>
        host.querySelector<HTMLElement>(".town-in-place")?.dataset.level ===
        "2",
      "Set up agents did not open the colleges",
    );
    await settle("set up agents");
    await universityClear("at its colleges", true);
    // Until one is chosen, each floor is its college's own control.
    const colleges = controls().filter((id) => id.startsWith("college:"));
    check(
      controls().includes("others") &&
        colleges.join(",") ===
          "college:claude,college:codex,college:pi,college:zephyr",
      `the University's floors are not every college bottom up: ${colleges.join(", ")}`,
    );
    // On a college, zoomed in on its floor with the tower's top off
    // screen: the Close stands at the tower's right wall, not out on the
    // room kept for the docked card (#1802).
    host
      .querySelector<HTMLElement>(
        '.town-in-place .town-in-place-control[data-control="college:codex"]',
      )
      ?.click();
    const card = () =>
      host.querySelector(".town-in-place-card, .town-in-place-sheet");
    await waitFor(
      () =>
        host.querySelector(
          '.town-in-place .town-in-place-control[data-control="college:codex"]',
        ) === null,
      "Codex's college did not open its floor",
    );
    await settle("onto Codex's floor");
    await universityClear("on Codex's floor", false);
    {
      const at = host
        .querySelector(".town-in-place-chrome > .place-close")!
        .getBoundingClientRect();
      const wall = host
        .querySelector(".town-in-place .town-in-place-building")!
        .getBoundingClientRect();
      check(
        wall.top < rect().top,
        `Codex's floor shows the tower's top, so the zoomed-in Close is not checked: ${JSON.stringify(wall)}`,
      );
      check(
        at.left >= wall.right - 0.5 &&
          at.left - wall.right <= (phone ? 64 : 12),
        `the University's Close is not at the tower's right wall on Codex's floor: ${JSON.stringify([at, wall])}`,
      );
    }
    // A signed-out floor opens its panel as a card: Escape closes it first.
    if (card()) {
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await waitFor(() => card() === null, "Escape did not close Codex's card");
    }
    // Escape steps down to the hall first.
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await waitFor(
      () =>
        host.querySelector<HTMLElement>(".town-in-place")?.dataset.level ===
        "1",
      "Escape did not step down from the colleges to the hall",
    );
    await settle("down to the hall");
  };
  const NAMES: Partial<Record<TownPlaceKey, string>> = {
    library: "Library",
    apartments: "Apartments",
    observatory: "Observatory",
    warehouse: "Warehouse",
    shipyard: "Shipyard",
    university: "University",
  };
  /**
   * The place open in place, then left with its Close (focus goes back to
   * what had it before it opened) or with Escape, which closes a docked card
   * first (the warehouse's), then the place.
   */
  const inPlace = async (
    key: TownPlaceKey,
    by: "close" | "escape" = "escape",
  ) => {
    const stage = () => host.querySelector<HTMLElement>(".town-in-place");
    const level = () => stage()?.dataset.level ?? "0";
    const settle = async (what: string) => {
      await clock.advance(FADE + GROW + 50);
      await waitFor(() => !town().flying, `the camera kept flying ${what}`);
    };
    await waitFor(
      () => stage()?.dataset.place === key && level() === "1",
      `a press on the ${key} building did not open it in place`,
    );
    check(
      document.querySelector(".modal.place-window") === null,
      `the ${key} building opened a window as well`,
    );
    await settle(`into ${key}`);
    if (key === "university") await university(settle);
    // The Library is a hall on screen; every other place keeps the path
    // and stands its Close on the building.
    const hall = host.querySelector<HTMLElement>(".town-in-place-hall");
    const view =
      hall ?? host.querySelector<HTMLElement>(".town-in-place-chrome");
    const close = view
      ? closeOf(key, `Close ${NAMES[key]}`, view, undefined, !hall)
      : null;
    if (close && view && !hall) {
      // Its placement loads with the first place opened (townInPlaceCloseOn).
      await waitFor(
        () => close.dataset.onBuilding !== undefined,
        `the ${key} building's Close was not put on the building`,
      );
      onBuilding(key, close, view);
      if (by === "close") {
        // Panned until the building's top-right corner leaves the screen
        // (right, else up), the Close waits on the nearest visible edge.
        for (const [dx, dy] of [
          [1, 0],
          [0, -1],
        ] as const) {
          const from = pointOn(town().layout!.places[key]!);
          const b = host
            .querySelector(".town-in-place .town-in-place-building")!
            .getBoundingClientRect();
          const screen = rect();
          if (!from) break;
          const shift = {
            x: dx * (screen.right - b.right + 80),
            y: dy * (b.top - screen.top + 80),
          };
          await drag(from, {
            clientX: Math.min(screen.right - 4, from.clientX + shift.x),
            clientY: Math.max(screen.top + 4, from.clientY + shift.y),
          });
          if (onBuilding(key, close, view)) {
            clamped.push(key);
            break;
          }
        }
        // On a phone, then down and left until the corner is below the
        // visible bottom edge, at the left where the Views button stands:
        // the Close waits above the floating controls, and a press still
        // reaches it. (A desktop has no controls there, and its Town stops
        // panning before a corner gets that low.)
        if (phone) {
          const outline = () =>
            host
              .querySelector(".town-in-place .town-in-place-building")!
              .getBoundingClientRect();
          const size = close.getBoundingClientRect().width;
          // Low enough that neither spot outside the corner (beside it or
          // above it) is on screen.
          const bottom = () =>
            rect().bottom - townPhoneControlsBand(view) - 12 + 6;
          const target = () => rect().left + 12 + size + 16;
          for (let step = 0; step < 4; step += 1) {
            const b = outline();
            if (b.top > bottom() && b.right < target() + 24) break;
            const from = pointOn(town().layout!.places[key]!);
            if (!from) break;
            const screen = rect();
            await drag(from, {
              clientX: Math.max(
                screen.left + 4,
                from.clientX + target() - b.right,
              ),
              clientY: Math.min(
                screen.bottom - 4,
                from.clientY + Math.max(0, bottom() + 40 - b.top),
              ),
            });
          }
          const b = outline();
          const low = b.top > bottom() && b.right > rect().left + size;
          if (onBuilding(key, close, view) && low) lowered.push(key);
          else
            notLowered.push(
              `${key} top ${Math.round(b.top)} of ${Math.round(bottom())}, right ${Math.round(b.right)}`,
            );
        }
      }
    }
    if (by === "close" && close) {
      const before = document.activeElement;
      close.click();
      await waitFor(() => level() === "0", `Close did not leave ${key}`);
      check(
        !document.activeElement ||
          document.activeElement === document.body ||
          document.activeElement === before ||
          !view?.contains(document.activeElement),
        `focus stayed on ${key}'s closed view`,
      );
    }
    for (let step = 0; step < 3 && level() !== "0"; step += 1) {
      const card = () =>
        host.querySelector(".town-in-place-card, .town-in-place-sheet");
      const docked = card() !== null;
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await waitFor(
        () => (docked ? card() === null : level() === "0"),
        `Escape did not step out of ${key}`,
      );
    }
    check(level() === "0", `${by} did not leave ${key}`);
    await settle(`out of ${key}`);
    await waitFor(() => stage() === null, `${key} stayed shown after ${by}`);
    // Leaving keeps the camera on the building: zoom out for the next.
    await zoomOut();
    leave();
  };
  for (const key of keys) await press(key, WINDOWS[key]);
  // Every place that opens in place had its corner panned off screen.
  const inPlaceKeys = keys.filter(
    (key) => WINDOWS[key] === null && key !== "library",
  );
  check(
    inPlaceKeys.every((key) => clamped.includes(key)),
    `a building's corner never left the screen to check its Close there: ${inPlaceKeys.filter((key) => !clamped.includes(key)).join(", ")}`,
  );
  // On a phone, at least one corner went below the bottom edge, above the
  // floating controls (#1791 review: Close once stood under Views there).
  check(
    !phone || lowered.length > 0,
    `no building's corner went below the bottom edge to check its Close there: ${notLowered.join("; ")}`,
  );
  if (keys.includes("apartments")) {
    // Apartments opens in place from its sign and from the town center's
    // Buildings ring too (town-apartments-blocks).
    // Opened from its focused sign, Close hands focus back to the sign.
    const sign = host.querySelector<HTMLButtonElement>(
      ".town-apartments-sign",
    )!;
    sign.focus();
    sign.click();
    await inPlace("apartments", "close");
    check(
      document.activeElement === sign,
      `Close left focus on ${document.activeElement?.className}, not the Apartments sign`,
    );
    const ring = () => host.querySelector<HTMLElement>(".town-center-ring");
    const choose = async (action: string, ringAfter: string | null) => {
      host
        .querySelector<HTMLButtonElement>(
          `.town-center-action[data-action="${action}"]`,
        )!
        .click();
      await waitFor(
        () => (ring()?.dataset.ring ?? null) === ringAfter,
        `choosing ${action} left the ring at ${ring()?.dataset.ring}`,
      );
    };
    host.querySelector<HTMLButtonElement>(".town-center-sign")!.click();
    await waitFor(() => ring() !== null, "the town center opened no ring");
    await choose("buildings", "buildings");
    await choose("apartments", null);
    await inPlace("apartments");
  }
  // Without GitHub the warehouse opens Integrations, still in the one frame.
  await disconnect();
  await waitFor(
    () =>
      host
        .querySelector(".town-warehouse-sign")
        ?.getAttribute("aria-label")
        ?.includes("connect GitHub") ?? false,
    "the warehouse sign did not show GitHub signed out",
  );
  // A second press on the same spot this soon would be a double tap (zoom).
  await clock.advance(400);
  await press("warehouse", "integrations", "escape");
  const [first] = frames;
  for (const { key, box } of frames)
    check(
      Math.abs(box.width - first!.box.width) <= 1 &&
        Math.abs(box.height - first!.box.height) <= 1,
      `the ${key} window is ${box.width}x${box.height}, the ${first!.key} window ${first!.box.width}x${first!.box.height}`,
    );
}
