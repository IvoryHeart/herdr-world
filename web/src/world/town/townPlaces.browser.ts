import { clock } from "../testing/installTestClock";
import { openLayerCount } from "../../layerStack";
import type { TownPlaceKey } from "./townPlaces";
import {
  TOWN_IN_PLACE_FADE_MS as FADE,
  TOWN_IN_PLACE_GROW_MS as GROW,
} from "./townInPlace";

/**
 * The window each place's building opens (PlaceWindow's `name`), or null for
 * a place that opens in place instead (the Library, #1593; Apartments,
 * town-apartments-blocks; the warehouse, town-warehouse-inside; the harbour,
 * town-shipyard-pier).
 */
const WINDOWS: Record<TownPlaceKey, string | null> = {
  post: "needs-you",
  library: null,
  apartments: null,
  observatory: "usage",
  warehouse: null,
  shipyard: null,
};

type Box = { x0: number; y0: number; x1: number; y1: number };

/**
 * Town's places in a real renderer (#1170): a press on each building itself,
 * away from its sign, opens that place's window, and every window is the
 * same frame. On a desktop it is a centred modal of one size over dimmed
 * Town; on a phone a sheet from the bottom that keeps a strip of Town above
 * it. Hovering a building lights its sign, and Escape closes the window.
 * The Library (#1593), Apartments and the warehouse open in place instead,
 * with no window, from their building and sign (Apartments also from the
 * town center's Buildings ring), and
 * Escape steps out, closing a docked card first.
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
    ["library", "observatory", "apartments"].every((key) =>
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
    }
  };

  const frames: { key: string; box: DOMRect }[] = [];
  /** Hovers (on a desktop) and presses the building, away from its sign. */
  const pressBuilding = async (key: TownPlaceKey) => {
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
  const press = async (key: TownPlaceKey, name: string | null) => {
    if (!(await pressBuilding(key))) return;
    if (name === null) {
      await inPlace(key);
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
      head !== null &&
        head.querySelector("h2") !== null &&
        head.querySelector(":scope > .close-button") !== null,
      `the ${key} window lacks the shared header and close button`,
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
    (document.activeElement ?? win).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await waitFor(() => frame() === null, `Escape left the ${key} window open`);
    leave();
  };
  /**
   * In Town's own renderer, pressing an agent in the Library, by its tag's
   * name and at its table, opens what it reads, and no error reaches the
   * page. Its agent is a Herdr TUI pane, whose ID holds a colon (`w1:p1`).
   */
  const pressReaders = async (
    level: () => string,
    settle: (what: string) => Promise<void>,
  ) => {
    const errors: string[] = [];
    const caught = (event: ErrorEvent) =>
      errors.push(String(event.error?.message ?? event.message));
    addEventListener("error", caught);
    const card = () =>
      host.querySelector<HTMLElement>(
        ".town-in-place-card, .town-in-place-sheet",
      );
    const escape = () =>
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    const opens = async (how: string, press: () => void) => {
      press();
      await waitFor(
        () =>
          errors.length > 0 ||
          (level() === "2" &&
            /web-builder: what it reads/.test(card()?.textContent ?? "") &&
            card()!.querySelector(".memory-agent-load") !== null),
        `pressing web-builder ${how} did not open what it reads`,
      );
      check(
        errors.length === 0,
        `pressing web-builder ${how} threw: ${errors.join("; ")}`,
      );
      check(
        host.querySelector(".world-view-failure") === null,
        `pressing web-builder ${how} broke the view`,
      );
      await settle(`up to what web-builder reads (${how})`);
      // Back to the Reading room: the card closes, then the level folds.
      escape();
      await waitFor(() => card() === null, `Escape left web-builder's card`);
      escape();
      await waitFor(() => level() === "1", "Escape stayed on All shelves");
      await settle("down to the Reading room");
    };
    try {
      const tag = () =>
        host.querySelector<HTMLButtonElement>(
          '.town-library-tag-name[aria-label="web-builder: what it reads"]',
        );
      await waitFor(() => tag() !== null, "the Library showed no web-builder");
      await opens("by its tag", () => tag()!.click());
      const seat = () =>
        host.querySelector<HTMLButtonElement>(
          '.town-in-place-control[data-control="seat-w1:p1"]',
        );
      await waitFor(() => seat() !== null, "web-builder has no seat");
      await opens("at its table", () => seat()!.click());
    } finally {
      removeEventListener("error", caught);
    }
  };
  const inPlace = async (key: TownPlaceKey) => {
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
    if (key === "library") await pressReaders(level, settle);
    // Escape closes a docked card first (the warehouse's), then the place.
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
    check(level() === "0", `Escape did not leave ${key}`);
    await settle(`out of ${key}`);
    await waitFor(() => stage() === null, `${key} stayed shown after Escape`);
    // Leaving keeps the camera on the building: zoom out for the next.
    await zoomOut();
    leave();
  };
  for (const key of keys) await press(key, WINDOWS[key]);
  if (keys.includes("apartments")) {
    // Apartments opens in place from its sign and from the town center's
    // Buildings ring too (town-apartments-blocks).
    host.querySelector<HTMLButtonElement>(".town-apartments-sign")!.click();
    await inPlace("apartments");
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
  await press("warehouse", "integrations");
  const [first] = frames;
  for (const { key, box } of frames)
    check(
      Math.abs(box.width - first!.box.width) <= 1 &&
        Math.abs(box.height - first!.box.height) <= 1,
      `the ${key} window is ${box.width}x${box.height}, the ${first!.key} window ${first!.box.width}x${first!.box.height}`,
    );
}
