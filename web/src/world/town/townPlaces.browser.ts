import { clock } from "../testing/installTestClock";
import { openLayerCount } from "../../layerStack";
import type { TownPlaceKey } from "./townPlaces";
import {
  TOWN_IN_PLACE_FADE_MS as FADE,
  TOWN_IN_PLACE_GROW_MS as GROW,
} from "./townInPlace";
import { townPhoneControlsBand } from "./TownInPlaceLayer";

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
   * A building open in place stands its Close on itself (#1791): 4 px inside
   * its top-right corner as drawn, so within the building, or with that
   * corner off screen on the visible edge nearest it (12 px in, above a
   * phone's floating controls); either way beside the location path or the
   * zoom controls when it would cover them. A phone, whose building's signs
   * reach its corner, stands it just above that corner, off the building,
   * wherever it fits (#1802), and hides the zoom controls. A press at its
   * centre hits it, and it covers none of the place's controls. Returns
   * whether the corner was off screen.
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
    const fit = (corner: { right: number; top: number }) => ({
      right: Math.min(edge.right, Math.max(edge.left + size, corner.right)),
      top: Math.min(edge.bottom - size, Math.max(edge.top, corner.top)),
    });
    const overlaps = (box: { right: number; top: number }) =>
      box.right - size < b.right + 5.5 &&
      box.right > b.left - 5.5 &&
      box.top < b.bottom + 5.5 &&
      box.top + size > b.top + 0.5;
    // A phone's Close stands above the corner whenever that is off the
    // building; else, as on a desktop, just inside the corner.
    const above = fit({ right: b.right, top: b.top - 6 - size });
    const outside = phone && !overlaps(above);
    const { right, top } = outside
      ? above
      : fit({ right: b.right - 4, top: b.top + 4 });
    const clear = [
      view.querySelector(".town-in-place-path"),
      host.querySelector(".town-zoom"),
      document.querySelector(".zen-dock"),
    ]
      .map((element) => element?.getBoundingClientRect())
      .filter((box): box is DOMRect => !!box?.width);
    // Just clear of the path or the zoom controls, beside it on one side.
    const besideX = clear.some(
      (box) => near(at.right, box.left - 6) || near(at.left, box.right + 6),
    );
    const besideY = clear.some(
      (box) => near(at.bottom, box.top - 6) || near(at.top, box.bottom + 6),
    );
    const where = JSON.stringify({ building: b, close: at, edge });
    check(
      (near(at.right, right) || besideX) &&
        (near(at.top, top) || besideY) &&
        at.left >= edge.left - 1 &&
        at.right <= edge.right + 1 &&
        at.top >= edge.top - 1 &&
        at.bottom <= edge.bottom + 1 &&
        !clear.some(
          (box) =>
            at.left < box.right &&
            at.right > box.left &&
            at.top < box.bottom &&
            at.bottom > box.top,
        ),
      `the ${key} building's Close is not on its top-right corner or the visible edge nearest it: ${where}`,
    );
    const off =
      b.right - 4 > edge.right ||
      b.right - 4 - size < edge.left ||
      b.top + 4 < edge.top ||
      b.top + 4 + size > edge.bottom;
    if (outside)
      check(
        !overlaps({ right: at.right, top: at.top }),
        `the ${key} building's Close on a phone is on the building: ${where}`,
      );
    else if (!off)
      check(
        at.left >= b.left - 0.5 &&
          at.right <= b.right + 0.5 &&
          at.top >= b.top - 0.5 &&
          at.bottom <= b.bottom + 0.5,
        `the ${key} building's Close is not within the building: ${where}`,
      );
    const hit = document.elementFromPoint(
      at.left + at.width / 2,
      at.top + at.height / 2,
    );
    check(
      hit !== null && (hit === close || close.contains(hit)),
      `a press on the ${key} building's Close hits ${hit?.className}, not the Close`,
    );
    return off;
  };
  /** What a place's control shows on screen: its box and its tag. */
  const shown = (control: HTMLElement) =>
    [control, ...control.querySelectorAll(".town-in-place-tag")]
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0);
  /**
   * On a phone, the open building's Close covers none of its controls,
   * signs and tags on screen as it is framed (the University's Set up, a
   * floor's + New agent), and Town's zoom controls are hidden while a
   * building is open (#1802). (A desktop's stands on the building's corner,
   * #1791; a building panned to fill the screen has controls everywhere.)
   */
  const clearOf = (key: string, close: HTMLElement) => {
    if (!phone) return;
    const at = close.getBoundingClientRect();
    const under = [
      ...host.querySelectorAll<HTMLElement>(
        ".town-in-place .town-in-place-control",
      ),
    ].filter((control) =>
      shown(control).some(
        (box) =>
          box.left < at.right - 0.5 &&
          box.right > at.left + 0.5 &&
          box.top < at.bottom - 0.5 &&
          box.bottom > at.top + 0.5,
      ),
    );
    check(
      under.length === 0,
      `the ${key} building's Close covers its ${under.map((control) => control.dataset.control).join(", ")}: ${JSON.stringify(at)}`,
    );
    const zoom = host.querySelector<HTMLElement>(".town-zoom");
    check(
      !zoom?.getBoundingClientRect().width,
      `Town's zoom controls stay on a phone over the open ${key} building`,
    );
  };
  /**
   * The University's controls `ids` stand whole on screen, below the path
   * and above a phone's floating controls, and a press at each one's centre
   * reaches it: nothing covers it (#1802).
   */
  const whole = (what: string, ids: readonly string[]) => {
    const view = host.querySelector<HTMLElement>(".town-in-place-chrome")!;
    const screen = view.getBoundingClientRect();
    const path = view
      .querySelector(":scope > .town-in-place-path")!
      .getBoundingClientRect();
    const floor = screen.bottom - townPhoneControlsBand(view);
    for (const id of ids) {
      const control = host.querySelector<HTMLElement>(
        `.town-in-place .town-in-place-control[data-control="${id}"]`,
      );
      const boxes = control ? shown(control) : [];
      check(boxes.length > 0, `${what} shows no ${id} control`);
      if (!control || !boxes.length) continue;
      const box = {
        left: Math.min(...boxes.map((each) => each.left)),
        right: Math.max(...boxes.map((each) => each.right)),
        top: Math.min(...boxes.map((each) => each.top)),
        bottom: Math.max(...boxes.map((each) => each.bottom)),
      };
      check(
        box.left >= screen.left - 0.5 &&
          box.right <= screen.right + 0.5 &&
          box.top >= path.bottom - 0.5 &&
          box.bottom <= floor + 0.5,
        `${what}'s ${id} is not whole on screen: ${JSON.stringify({ box, screen, path: path.bottom, floor })}`,
      );
      const tag = boxes.at(-1)!;
      const hit = document.elementFromPoint(
        (tag.left + tag.right) / 2,
        (tag.top + tag.bottom) / 2,
      );
      check(
        hit !== null && control.contains(hit),
        `a press on ${what}'s ${id} hits ${hit?.closest<HTMLElement>("[data-control]")?.dataset.control ?? hit?.className}, not the control`,
      );
    }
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
  const university = async (settle: (what: string) => Promise<void>) => {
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
    // The hall's controls: its agents' tags (Hire), the page arrows,
    // + New agent and Set up agents, whole and reachable.
    whole(
      "the University's hall",
      hall.filter(
        (id) =>
          id.startsWith("tag:") ||
          ["new", "up", "previous", "next"].includes(id),
      ),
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
    // Until one is chosen, each floor is its college's own control.
    const colleges = controls().filter((id) => id.startsWith("college:"));
    check(
      controls().includes("others") &&
        colleges.join(",") ===
          "college:claude,college:codex,college:pi,college:zephyr",
      `the University's floors are not every college bottom up: ${colleges.join(", ")}`,
    );
    const view = host.querySelector<HTMLElement>(".town-in-place-chrome")!;
    const close = view.querySelector<HTMLElement>(":scope > .place-close")!;
    onBuilding("university", close, view);
    clearOf("university", close);
    // One college's floor, zoomed in on: the tower's top is off screen, so
    // Close waits at its visible top right, by its right wall (#1802: it
    // once stood past the docked card's room), and the floor's controls
    // stand whole beside it.
    host
      .querySelector<HTMLElement>(
        '.town-in-place .town-in-place-control[data-control="college:codex"]',
      )!
      .click();
    await waitFor(
      () => controls().includes("enrol:codex"),
      "the Codex college did not open its floor",
    );
    await settle("to the codex floor");
    onBuilding("university", close, view);
    clearOf("university", close);
    const tower = host
      .querySelector(".town-in-place .town-in-place-building")!
      .getBoundingClientRect();
    const shut = close.getBoundingClientRect();
    check(
      tower.top < view.getBoundingClientRect().top &&
        Math.abs(shut.right - tower.right) <= 8,
      `the University's Close is not by its right wall with its top off screen: ${JSON.stringify({ tower, close: shut })}`,
    );
    whole("the Codex floor", [
      "enrol:codex",
      "skills:codex",
      "mcp:codex",
      "agents:codex",
    ]);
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
      clearOf(key, close);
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
          const bottom = () =>
            rect().bottom - townPhoneControlsBand(view) - 12 - size - 4;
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
    check(
      !!host.querySelector(".town-zoom")?.getBoundingClientRect().width,
      `Town's zoom controls did not come back after ${key}`,
    );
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
