import { clock } from "../testing/installTestClock";
import { openLayerCount } from "../../layerStack";
import { agentStarts } from "../agentStarts";
import { requestTownPlace } from "../spatial/placeRequest";
import {
  TOWN_IN_PLACE_FADE_MS as FADE,
  TOWN_IN_PLACE_GROW_MS as GROW,
} from "../spatial/inPlace";

type Check = (condition: boolean, message: string) => void;
type WaitFor = (condition: () => boolean, message: string) => Promise<void>;

/**
 * Places that open in place, in a real renderer (#1589), on the synthetic
 * test place (TownInPlaceFixture.tsx, `?townInPlaceFixture`): it has a front
 * wall, two levels, an undimmed area in front and a host picker in its path.
 * Its sign, its building and another view open it; its wall fades, its
 * second level grows and folds back, the rest of Town dims, and Back, Escape
 * and the path step out one level at a time; zooming and panning never close
 * it, Close does. Its controls are focusable, named
 * and in the place's order; its cards are one frame, a sheet on a phone. Under
 * `reduced` motion every level appears and goes at once.
 */
export async function checkTownInPlace(
  host: HTMLElement,
  check: Check,
  waitFor: WaitFor,
  phone: boolean,
  reduced: boolean,
) {
  const town = () => window.__HERDR_TOWN_RENDERER__!;
  const canvas = host.querySelector<HTMLElement>(".town-canvas-host")!;
  await waitFor(
    () => town().layout?.places.observatory != null,
    "the renderer reported no test place building",
  );
  const stage = () => host.querySelector<HTMLElement>(".town-in-place");
  const level = () => stage()?.dataset.level ?? "0";
  const motion = (name: "--open" | "--rise") =>
    Number(stage()?.style.getPropertyValue(name) || "NaN");
  const all = (selector: string) => [
    ...host.querySelectorAll<HTMLElement>(selector),
  ];
  const controls = () =>
    all(".town-in-place-control").map((control) => control.dataset.control);
  const path = () =>
    all(".town-in-place-path li").map((step) => step.textContent);
  const paints = (layer: string) =>
    Number(
      host.querySelector<HTMLElement>(`[data-layer="${layer}"]`)?.dataset
        .paints ?? 0,
    );
  const view = () => canvas.getBoundingClientRect();
  const rectOf = (selector: string) =>
    host.querySelector<HTMLElement>(selector)?.getBoundingClientRect() ?? null;
  const settle = async (what: string) => {
    await clock.advance(FADE + GROW + 50);
    await waitFor(() => !town().flying, `the camera kept flying ${what}`);
    await clock.advance(50);
  };
  const key = (name: string) =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true }),
    );
  const control = (id: string) =>
    host.querySelector<HTMLButtonElement>(`[data-control="${id}"]`);
  const covers = (rects: DOMRect[], x: number, y: number) =>
    rects.some((r) => x >= r.left && x < r.right && y >= r.top && y < r.bottom);
  const dims = () =>
    all(".town-in-place-dim > div:not(.town-in-place-dim-upper)").map((dim) =>
      dim.getBoundingClientRect(),
    );

  // From its sign: the first level, the wall fading in over the motion.
  const sign = host.querySelector<HTMLButtonElement>(
    ".town-in-place-fixture-sign",
  );
  check(sign !== null, "the test place has no sign");
  sign?.click();
  await waitFor(() => level() === "1", "the sign did not open the place");
  if (reduced)
    check(
      motion("--open") === 1,
      `under reduced motion the wall did not fade at once: ${motion("--open")}`,
    );
  else {
    check(motion("--open") === 0, "the wall began faded");
    await clock.advance(FADE / 2);
    const half = motion("--open");
    check(half > 0 && half < 1, `the wall did not fade gradually: ${half}`);
  }
  await settle("onto the first level");
  check(motion("--open") === 1, "the wall did not fade fully");
  check(
    getComputedStyle(host.querySelector(".town-in-place-inside")!).opacity ===
      "1",
    "the first level is not shown where the wall faded",
  );
  check(
    getComputedStyle(host.querySelector(".town-in-place-dim")!).opacity === "1",
    "the rest of Town is not dimmed",
  );
  // The first level does not grow the building.
  check(motion("--rise") === 0, "the first level grew the building");
  const upper = rectOf(".town-in-place-upper")!;
  const grow = rectOf(".town-in-place-grow")!;
  check(
    Math.abs(grow.top - upper.bottom) < 1,
    `the second level shows at the first: ${grow.top} vs ${upper.bottom}`,
  );
  // The camera settled on the whole building, on screen.
  const hall = rectOf('[data-layer="hall"]')!;
  const screen = view();
  check(
    hall.left >= screen.left - 1 &&
      hall.right <= screen.right + 1 &&
      hall.top >= screen.top - 1 &&
      hall.bottom <= screen.bottom + 1,
    `the camera did not frame the place: ${JSON.stringify([hall, screen])}`,
  );
  // Dimmed around the place, never over it nor over what it keeps undimmed.
  const middle = (r: DOMRect) => [
    (r.left + r.right) / 2,
    (r.top + r.bottom) / 2,
  ];
  const [hx, hy] = middle(hall);
  check(!covers(dims(), hx!, hy!), "the dim covers the open place");
  check(
    !covers(dims(), hx!, hall.bottom + town().zoom * 16),
    "the dim covers the area the place keeps undimmed",
  );
  check(
    covers(dims(), screen.left + 4, screen.top + 4) ||
      covers(dims(), screen.right - 4, screen.bottom - 4),
    "the rest of Town is not under the dim",
  );

  // The location path, and the place's control in it.
  check(
    JSON.stringify(path()) === JSON.stringify(["Town", "Test place"]),
    `the path at the first level: ${JSON.stringify(path())}`,
  );
  check(
    host.querySelector('.town-in-place-path [aria-current="location"]')
      ?.textContent === "Test place",
    "the path does not mark where the user is",
  );
  check(
    host.querySelector('.town-in-place-slot select[aria-label="Host"]') !==
      null,
    "the place's host picker is not in the path",
  );

  // The first level's controls only, named, in the place's order, pinned
  // over their objects, the first focused.
  check(
    JSON.stringify(controls()) ===
      JSON.stringify(["desk-1", "desk-2", "lamp", "walk-out", "up"]),
    `the first level's controls: ${JSON.stringify(controls())}`,
  );
  for (const button of all(".town-in-place-control")) {
    check(
      !!button.getAttribute("aria-label") && button.tabIndex === 0,
      `a control has no name or is not focusable: ${button.dataset.control}`,
    );
    const r = button.getBoundingClientRect();
    check(
      r.left >= hall.left - 1 &&
        r.right <= hall.right + 1 &&
        r.top >= hall.top - 1 &&
        r.bottom <= hall.bottom + 1,
      `the ${button.dataset.control} control is not over its object`,
    );
  }
  check(
    (document.activeElement as HTMLElement | null)?.dataset.control ===
      "desk-1",
    "the first level's first control does not have focus",
  );

  // A layer paints again only when its facts change: not while the camera
  // settles nor on a re-render, only when its own facts do.
  const hallPaints = paints("hall");
  const floorsPaints = paints("floors");
  check(hallPaints >= 1, "the first level was never painted");
  await settle("after opening");
  check(
    paints("hall") === hallPaints && paints("floors") === floorsPaints,
    "a layer repainted with no change to its facts",
  );
  control("lamp")?.click();
  await waitFor(
    () => paints("hall") === hallPaints + 1,
    "the lamp's layer did not repaint",
  );
  check(paints("floors") === floorsPaints, "an unchanged layer repainted");

  // One card frame: beside its object on a desktop, a sheet on a phone with
  // the place above it.
  control("desk-1")?.click();
  await waitFor(
    () => control("desk-1")?.getAttribute("aria-expanded") === "true",
    "the desk's card did not open",
  );
  check(paints("hall") === hallPaints + 1, "opening a card repainted a layer");
  if (phone) {
    const sheet = rectOf(".town-in-place-sheet");
    check(
      sheet !== null && rectOf(".town-in-place-card") === null,
      "a phone's card is not a bottom sheet",
    );
    if (sheet) {
      // At the foot of the screen, clear of the phone's dock, whose
      // buttons stand 64 px tall.
      const foot = window.innerHeight - sheet.bottom;
      // It ends at the bottom, above the phone's floating controls' band
      // (WorldViewPicker.css), so they never cover its buttons.
      const band =
        window.innerHeight -
        (document
          .querySelector(".world-view-picker-phone")
          ?.getBoundingClientRect().top ?? window.innerHeight);
      check(
        foot >= 64 &&
          foot <= 96 &&
          sheet.bottom <= window.innerHeight - band + 1,
        `the sheet does not stand just above the phone's controls: ${foot} px up (band ${band})`,
      );
      // A press at each of its buttons reaches that button.
      for (const button of host.querySelectorAll<HTMLElement>(
        ".town-in-place-sheet button",
      )) {
        button.scrollIntoView({ block: "nearest" });
        const box = button.getBoundingClientRect();
        const hit = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        check(
          hit !== null && button.contains(hit),
          `a press at ${button.textContent} reaches ${hit?.textContent ?? "nothing"}`,
        );
      }
      await settle("above the sheet");
      const above = rectOf('[data-layer="hall"]')!;
      check(
        above.bottom <= sheet.top + 1,
        `the place is not above the sheet: ${above.bottom} > ${sheet.top}`,
      );
    }
  } else {
    const card = rectOf(".town-in-place-card");
    const desk = control("desk-1")!.getBoundingClientRect();
    check(
      card !== null && rectOf(".town-in-place-sheet") === null,
      "a desktop's card is not beside its object",
    );
    if (card)
      check(
        card.left >= desk.right - 1 && Math.abs(card.top - desk.top) < 2,
        `the card is not beside its desk: ${JSON.stringify([card, desk])}`,
      );
  }
  key("Escape");
  await waitFor(
    () => control("desk-1")?.getAttribute("aria-expanded") === "false",
    "Escape did not close the card",
  );
  check(level() === "1", "Escape closed more than the card");

  // The walk-out: an agent steps out of the place's door to its desk.
  const starts = agentStarts().length;
  control("walk-out")?.click();
  const start = agentStarts()[starts];
  check(
    start?.door !== undefined && start.from === "elsewhere",
    "the walk-out started no arrival from the place's door",
  );
  await waitFor(
    () =>
      host.querySelector(
        reduced
          ? ".town-arrival-welcome"
          : ".town-arrival-walker[data-out], .town-arrival-welcome[data-welcome]",
      ) !== null,
    "the walk-out shows no arrival",
  );
  if (reduced)
    check(
      host.querySelector(".town-arrival-walker[data-out]") === null,
      "under reduced motion the agent walked",
    );

  // Up: the second level grows upward, framed above the town if need be.
  control("up")?.click();
  await waitFor(() => level() === "2", "Up did not open the second level");
  if (reduced)
    check(
      motion("--rise") === 1,
      "under reduced motion it did not grow at once",
    );
  else {
    await clock.advance(GROW / 2);
    const half = motion("--rise");
    check(
      half > 0 && half < 1,
      `the second level did not grow gradually: ${half}`,
    );
  }
  await settle("onto the second level");
  const grown = rectOf(".town-in-place-grow")!;
  const room = rectOf(".town-in-place-upper")!;
  check(
    motion("--rise") === 1 && Math.abs(grown.top - room.top) < 1,
    "the second level did not grow fully",
  );
  check(
    room.top >= view().top - 1,
    `the grown building is not framed: ${room.top} < ${view().top}`,
  );
  check(
    JSON.stringify(controls()) === JSON.stringify(["room-a", "room-b"]),
    `the second level's controls: ${JSON.stringify(controls())}`,
  );
  check(
    JSON.stringify(path()) ===
      JSON.stringify(["Town", "Test place", "Upper floor"]),
    `the path at the second level: ${JSON.stringify(path())}`,
  );
  // The host picker changes what the second level shows.
  const picker = host.querySelector<HTMLSelectElement>(
    '.town-in-place-slot select[aria-label="Host"]',
  )!;
  const before = paints("floors");
  picker.value = "host-b.example";
  picker.dispatchEvent(new Event("change", { bubbles: true }));
  await waitFor(
    () => paints("floors") === before + 1,
    "the host picker did not repaint the second level",
  );

  // The path steps out to the first level: the building folds back.
  // A layer paint does not establish that React has committed its chrome.
  // Require the actual control instead of silently skipping a missing click.
  const placeStep = () =>
    [
      ...host.querySelectorAll<HTMLButtonElement>(
        ".town-in-place-path li button",
      ),
    ].find((button) => button.textContent === "Test place");
  await waitFor(
    () => placeStep() !== undefined,
    "the path has no Test place control after the host changed",
  );
  placeStep()!.click();
  await waitFor(() => level() === "1", "the path did not step out a level");
  if (!reduced) {
    await clock.advance(GROW / 2);
    const half = motion("--rise");
    check(half > 0 && half < 1, `the building did not fold gradually: ${half}`);
  }
  await settle("back to the first level");
  check(motion("--rise") === 0, "the building did not fold back");
  check(motion("--open") === 1, "folding back closed the place");

  // Escape twice from the second level returns to Town with nothing dimmed.
  control("up")?.click();
  await waitFor(() => level() === "2", "Up did not open the second level");
  await settle("onto the second level again");
  key("Escape");
  await waitFor(() => level() === "1", "the first Escape did not fold back");
  key("Escape");
  await waitFor(() => level() === "0", "the second Escape did not leave");
  await settle("back to Town");
  check(stage() === null, "the place is still shown after leaving it");
  check(openLayerCount() === 0, "leaving the place left a layer open");
  check(
    host.querySelector(".town-in-place-path") === null,
    "the location path stayed",
  );
  check(town().camera.y >= 0, "the camera stayed above the town");

  // The camera moves freely while a place is open (#1665): zooming out, even
  // past the minimum, and panning Town never close it nor step it out.
  const wheelOut = async (steps: number) => {
    for (let step = 0; step < steps; step += 1) {
      const box = view();
      canvas.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY: 100,
          clientX: box.left + box.width / 2,
          clientY: box.top + box.height / 2,
        }),
      );
      await clock.advance(50);
    }
  };
  sign?.click();
  await waitFor(() => level() === "1", "the sign did not open it to zoom out");
  await settle("onto the first level to zoom out");
  control("up")?.click();
  await waitFor(() => level() === "2", "Up did not grow it to zoom out");
  await settle("onto the second level to zoom out");
  const grownZoom = town().zoom;
  await wheelOut(12);
  await settle("after zooming out");
  const outZoom = town().zoom;
  check(
    outZoom < grownZoom * 0.75,
    `the wheel did not zoom out: ${grownZoom} -> ${outZoom}`,
  );
  check(level() === "2", `zooming out stepped the place out to ${level()}`);
  check(motion("--rise") === 1, "zooming out folded the building back");
  check(motion("--open") === 1, "zooming out closed the place");
  check(
    Math.abs(town().zoom - outZoom) / outZoom < 0.2,
    `the camera flew back after a zoom out: ${outZoom} -> ${town().zoom}`,
  );
  check(
    control("room-a") !== null,
    "the open level's controls went away on a zoom out",
  );
  // A pan from the dimmed Town around the place keeps it open too.
  const panFrom = { x: view().left + 24, y: view().top + view().height / 2 };
  const panned = { x: town().camera.x, y: town().camera.y };
  const drag = (type: string, dx: number) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 73,
        pointerType: phone ? "touch" : "mouse",
        isPrimary: true,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: panFrom.x + dx,
        clientY: panFrom.y,
      }),
    );
  drag("pointerdown", 0);
  for (let step = 1; step <= 6; step += 1) {
    drag("pointermove", step * 20);
    await clock.advance(16);
  }
  drag("pointerup", 120);
  await settle("after panning");
  check(
    town().camera.x !== panned.x || town().camera.y !== panned.y,
    "the drag did not pan Town",
  );
  check(level() === "2", `panning stepped the place out to ${level()}`);
  check(motion("--open") === 1, "panning closed the place");
  // Close leaves the place at once, from either level.
  const close = host.querySelector<HTMLButtonElement>(
    ".town-in-place-chrome > .place-close",
  );
  check(
    close?.getAttribute("aria-label") === "Close Test place" &&
      close.getAttribute("title") === "Close Test place",
    "the place has no named Close with a tooltip",
  );
  if (close) {
    const target = close.getBoundingClientRect();
    const least = phone ? 44 : 24;
    check(
      target.width >= least && target.height >= least,
      `Close is smaller than ${least} px: ${target.width}x${target.height}`,
    );
  }
  close?.click();
  await waitFor(() => level() === "0", "Close did not leave the place");
  await settle("back to Town after Close");
  check(stage() === null, "Close left Town dimmed");
  check(openLayerCount() === 0, "Close left a layer open");

  // Back steps out too.
  sign?.click();
  await waitFor(() => level() === "1", "the sign did not open it again");
  host.querySelector<HTMLButtonElement>(".town-in-place-back")?.click();
  await waitFor(() => level() === "0", "Back did not leave the place");
  await settle("after Back");

  // Another view opens it straight at its second level, on a target.
  requestTownPlace("observatory", { from: "view", level: 2, target: "b" });
  await waitFor(() => level() === "2", "another view did not open it");
  check(
    JSON.stringify(path()) ===
      JSON.stringify(["Town", "Test place", "Upper floor", "Room B"]),
    `the path on a target: ${JSON.stringify(path())}`,
  );
  await settle("onto the target");
  key("Escape");
  key("Escape");
  await waitFor(() => level() === "0", "Escape twice did not leave");
  await settle("back to Town again");

  // Its building opens it in place, not in the place window.
  const box = town().layout!.places.observatory!;
  const signs = all("[data-town-place], .town-in-place-fixture-sign").map(
    (element) => element.getBoundingClientRect(),
  );
  const { zoom, camera } = town();
  const at = [0.5, 0.3, 0.7]
    .flatMap((fy) => [0.5, 0.3, 0.7].map((fx) => [fx, fy] as const))
    .map(([fx, fy]) => ({
      clientX:
        screen.left +
        (box.x0 + (box.x1 - box.x0) * fx - camera.x) * zoom +
        screen.width / 2,
      clientY:
        screen.top +
        (box.y0 + (box.y1 - box.y0) * fy - camera.y) * zoom +
        screen.height / 2,
    }))
    .find(
      (point) =>
        point.clientX > screen.left + 4 &&
        point.clientX < screen.right - 4 &&
        point.clientY > screen.top + 4 &&
        point.clientY < screen.bottom - 4 &&
        !covers(signs, point.clientX, point.clientY),
    );
  check(at !== undefined, "the test place's building is not on screen");
  if (at) {
    for (const type of ["pointerdown", "pointerup"])
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 72,
          pointerType: phone ? "touch" : "mouse",
          isPrimary: true,
          button: 0,
          buttons: type === "pointerdown" ? 1 : 0,
          ...at,
        }),
      );
    await waitFor(() => level() === "1", "its building did not open it");
    check(
      document.querySelector(".modal.place-window") === null,
      "its building opened the place window as well",
    );
    key("Escape");
    await waitFor(() => level() === "0", "Escape did not leave it");
    await settle("at the end");
  }
}
