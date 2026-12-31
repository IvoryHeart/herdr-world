import { createElement } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { shipyardStore } from "./shipyard/shipyardStore";
import {
  FIXTURE_UNRELEASED,
  shipyardFixtureCatalog,
  shipyardFixtureSnapshot,
  type ShipyardFixtureMode,
} from "./shipyard/shipyardFixture";
import { TownShipyard } from "./town/TownShipyard";
import {
  TownInPlaceChrome,
  TownInPlaceContext,
  TownInPlaceController,
  TownInPlaceStage,
} from "./town/TownInPlaceLayer";
import { TownPlaces } from "./town/townPlaces";
import type { TownRendererHandle } from "./town/townRenderer";
import { TownPlacesContext } from "./town/useTownPlace";
import { townBrowserClock } from "./town/townBrowserClock";
import { TownCamera } from "./town/townCamera";
import { townHarbourLot, townLanesShown } from "./town/townHarbour";
import { layoutTown, townShapeFor } from "./town/townLayout";
import { townPhoneShape } from "./town/townLots";
import { TownWorldTransform } from "./town/townWorldTransform";
import { townViewport } from "./town/scene/townSceneCamera";
import { TownZoomControls } from "./town/TownZoomControls";
import "../styles/tokens.css";
import "../styles/base.css";
import "./town/town.css";
import "./town/townOverlay.css";

// Town's harbour in real Chrome with its real CSS (#1148): every lane's
// lighthouse lamp is the topmost thing where it shines, at the camera's
// widest, home and closest zoom, on a phone and a desktop, even with a ship
// pushed over it (a release sailing in passes the pier head). With `walk`
// (#1594) the harbour opens instead, framed clear of Town's zoom controls,
// its Close standing just outside the building's top-right corner as the
// camera pans and zooms (#1802), and the first lane's pier is walked: at
// the pier zoom the camera settles on, its close-up lamp is above its ships,
// the art settles crisp, and a release shipped by a second read launches
// from the slipway, or with `reduce` (reduced motion) is only marked.
// Synthetic projects from the Shipyard fixture only.

const failures: string[] = [];
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(message);
};
const query = new URLSearchParams(location.search);
const mode = (query.get("mode") ?? "many") as ShipyardFixtureMode;
const reduce = query.has("reduce");
const walk = query.has("walk");

const frame = () =>
  new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );
async function until(test: () => boolean, what: string) {
  for (let i = 0; i < 200; i += 1) {
    if (test()) return;
    await frame();
  }
  throw new Error(`timed out: ${what}`);
}

async function run() {
  const width = innerWidth;
  const height = innerHeight;
  // The shape Town itself takes at this size (TownCanvas).
  const shape = townShapeFor(width, height);
  const phone = townPhoneShape(shape);
  if (phone !== query.has("phone"))
    throw new Error(
      `a ${width}×${height} page took ${phone ? "" : "not "}the phone shape`,
    );
  // `large`: eight hosts with six rooms each, a town whose widest zoom is
  // far below the usual two hosts' (the review case for #1148).
  const large = query.has("large");
  const hosts = Array.from({ length: large ? 8 : 2 }, (_, index) => ({
    key: `h${index}`,
    displayOrder: index,
  }));
  const layout = layoutTown(
    {
      hosts,
      rooms: hosts.flatMap((host) =>
        Array.from({ length: large ? 6 : 3 }, (_, order) => ({
          key: `${host.key}/${order}`,
          hostKey: host.key,
          order,
          deskKeys: [`${host.key}/${order}/0`, `${host.key}/${order}/1`],
        })),
      ),
    },
    shape,
  ).layout;
  const lot = townHarbourLot(layout);
  const released = shipyardFixtureCatalog(mode, Date.now()).repositories.filter(
    (repo) => repo !== FIXTURE_UNRELEASED,
  );
  const shown = townLanesShown(lot, released.length);
  const more = released.length > shown ? 1 : 0;
  const partial = query.has("partial") && more > 0;
  const remaining = Promise.withResolvers<void>();
  if (!partial) remaining.resolve();
  /** Set once the pier is walked: the second read ships a release. */
  let shipped = false;
  shipyardStore.useFetch(async (input) => {
    const repo = new URL(String(input), location.href).searchParams.get("repo");
    // Reproduce the failing CI schedule: all visible lamps arrive before any
    // overflow project. Hold actual store reads, rather than sleeping under load.
    if (repo && released.indexOf(repo) >= shown) await remaining.promise;
    const now = Date.now();
    if (!repo) return Response.json(shipyardFixtureCatalog(mode, now));
    const snapshot = shipyardFixtureSnapshot(mode, now, repo);
    const data = snapshot.data;
    if (!shipped || repo !== released[0] || !data)
      return Response.json(snapshot);
    const [first] = data.releases.items;
    return Response.json({
      ...snapshot,
      data: {
        ...data,
        releases: {
          ...data.releases,
          items: [
            {
              ...first!,
              id: 9_001,
              tag: "v9.0.0",
              version: "9.0.0",
              name: "v9.0.0",
              channel: "stable",
              publishedAt: now,
              url: "https://example.com/example-org/releases/tag/v9.0.0",
            },
            ...data.releases.items,
          ],
        },
      },
    });
  });
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;overflow:hidden";
  const world = document.createElement("div");
  world.className = "town-world place-world";
  host.append(world);
  document.body.append(host);
  // Hit-test by what is painted on top: the harbour's art lets presses
  // through to the town, so make every part of it a target here.
  const style = document.createElement("style");
  style.textContent = ".town-world * { pointer-events: auto !important; }";
  document.head.append(style);
  const camera = new TownCamera();
  camera.reducedMotion = true;
  // A walked pier is framed with Town's own insets (townViewport), which
  // set the zoom its phone targets are measured at.
  camera.configure(
    layout,
    walk
      ? townViewport(width, height, { left: 0, right: 0 })
      : { width, height, inset: { top: 0, right: 0, bottom: 0, left: 0 } },
  );
  const transform = new TownWorldTransform(world, townBrowserClock);
  // A drawn frame, as Town's (TownCanvas `onFrame`): the world is placed
  // for the camera, then the open place hears of it, which stands its Close
  // on the building (#1791).
  const place = () => {
    transform.place(
      width / 2 - camera.x * camera.z,
      height / 2 - camera.y * camera.z,
      camera.z,
    );
    controller.drew(camera);
  };
  // The in-place controller settles this camera as Town's renderer would.
  const renderer = {
    current: { camera, invalidate: place } as unknown as TownRendererHandle,
  };
  const controller = new TownInPlaceController(renderer);
  controller.attach();
  createRoot(world).render(
    createElement(
      TownPlacesContext.Provider,
      { value: new TownPlaces() },
      createElement(
        TownInPlaceContext.Provider,
        { value: controller },
        createElement(TownShipyard, { layout, renderer: { current: null } }),
        createElement(TownInPlaceStage, { controller, layout }),
        // The open place's chrome (its path and Close) is on screen, beside
        // the zoomed world, and Town's zoom controls after it, as in Town
        // (TownCanvas.tsx), never scaled by the camera. The open harbour is
        // framed clear of the zoom controls and its Close keeps clear of
        // them (#1802).
        createPortal(createElement(TownInPlaceChrome, { controller }), host),
        createPortal(
          createElement(TownZoomControls, { onStep() {}, onAll() {} }),
          host,
        ),
      ),
    ),
  );

  const lamps = () => [
    ...world.querySelectorAll<HTMLElement>(".town-harbour-lamp"),
  ];
  const piers = () => world.querySelectorAll(".town-harbour-pier").length;
  const hasShip = () => world.querySelector(".town-harbour-ship") !== null;
  // Lanes appear as each project's releases arrive: with exactly `shown`
  // projects read there are `shown` lamps but no "+N" lane yet, so wait for
  // every pier, not only the lamps.
  const ready = () =>
    lamps().length === shown && piers() === shown + more && hasShip();
  if (partial) {
    await until(
      () => lamps().length === shown && piers() === shown && hasShip(),
      `${shown} lamps before the overflow reads`,
    );
    check(!ready(), "partial release reads admitted before the overflow pier");
    remaining.resolve();
  }
  await until(ready, `${shown} lanes with ships and ${shown + more} piers`);
  check(piers() === shown + more, `${piers()} piers for ${shown + more} lanes`);
  check(
    !world.querySelector(`[aria-label="Shipping lane ${FIXTURE_UNRELEASED}"]`),
    "a project with no release has a lane",
  );

  if (walk) {
    await openHarbour();
    await walkPier();
    return;
  }
  const limits = camera.limits!;
  const zooms = { widest: limits.min, home: limits.home, closest: limits.max };
  // Every check below is a layout query (bounding box, hit test), which the
  // browser brings up to date synchronously after a style write. Waiting for
  // painted frames instead made each scene ~100 rasters of the whole harbour
  // (its flags, ships and lamps animate forever) at a new zoom; on a starved
  // runner those frames came hundreds of milliseconds apart and a scene ran
  // past its deadline.
  for (const [name, z] of Object.entries(zooms))
    for (const lamp of lamps()) {
      const lane = lamp.closest<HTMLElement>(".town-harbour-lane")!;
      const label = `${phone ? "phone" : "desktop"} ${name} zoom, ${lane.getAttribute("aria-label")}`;
      const tower = lamp.parentElement!;
      const left = Number.parseFloat(tower.style.left);
      const top = Number.parseFloat(tower.style.top);
      camera.jumpTo(left + 10, top + 6, z);
      place();
      const box = lamp.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (x < 0 || y < 0 || x > width || y > height) {
        failures.push(
          `${label}: the lamp cannot be brought on screen (${x}, ${y})`,
        );
        continue;
      }
      check(
        box.width >= 8 && box.height >= 3,
        `${label}: the lamp is ${box.width.toFixed(1)}×${box.height.toFixed(1)} px on screen`,
      );
      const hit = () => document.elementFromPoint(x, y);
      check(hit() === lamp, `${label}: ${describe(hit())} covers the lamp`);
      // A ship over the pier head (sailing in) still passes under the light.
      const ship = lane.querySelector<HTMLElement>(".town-harbour-ship");
      if (!ship) continue;
      const kept = { left: ship.style.left, top: ship.style.top };
      ship.style.left = `${left - 24}px`;
      ship.style.top = `${top - 12}px`;
      check(
        hit() === lamp,
        `${label}: a ship over it covers the lamp (${describe(hit())})`,
      );
      Object.assign(ship.style, kept);
    }

  /**
   * The open level's controls on screen: every full board reads whole (no
   * clipped name or sign line), and on a phone every control is a 44 px
   * target overlapping no other (style guide: hit areas).
   */
  function checkControls(where: string) {
    const first = world.querySelector<HTMLElement>(
      ".town-in-place-control[data-look='board']",
    )?.dataset.control;
    const controls = [
      ...world.querySelectorAll<HTMLElement>(".town-in-place-control"),
    ].map((control) => ({
      id: control.dataset.control,
      box: control.getBoundingClientRect(),
    }));
    check(controls.length > 0, `${where}: no controls`);
    if (phone)
      for (const [index, { id, box }] of controls.entries()) {
        check(
          box.width >= 44 - 0.5 && box.height >= 44 - 0.5,
          `${where}: ${id} takes presses over ${box.width.toFixed(1)}×${box.height.toFixed(1)} px`,
        );
        for (const other of controls.slice(index + 1)) {
          const across =
            Math.min(box.right, other.box.right) -
            Math.max(box.left, other.box.left);
          const down =
            Math.min(box.bottom, other.box.bottom) -
            Math.max(box.top, other.box.top);
          check(
            across <= 0.5 || down <= 0.5,
            `${where}: ${id} overlaps ${other.id} by ${across.toFixed(1)}×${down.toFixed(1)} px`,
          );
        }
      }
    for (const plate of world.querySelectorAll<HTMLElement>(
      ".town-in-place-control .town-pier-in[data-at='fill']",
    )) {
      const id = plate.closest<HTMLElement>(".town-in-place-control")!.dataset
        .control;
      check(
        plate.scrollWidth <= plate.clientWidth + 1 &&
          plate.scrollHeight <= plate.clientHeight + 1,
        `${where}: ${id} clips its text (${plate.scrollWidth}×${plate.scrollHeight} in ${plate.clientWidth}×${plate.clientHeight})`,
      );
      // Whole on screen; on a phone, which frames the harbour's top at its
      // width and pans to the rest, whole across.
      const box = plate.getBoundingClientRect();
      const across = box.left >= -0.5 && box.right <= width + 0.5;
      const down = box.top >= -0.5 && box.bottom <= height + 0.5;
      check(
        across && (down || (phone && id !== first)),
        `${where}: ${id} is off screen (${box.left.toFixed(1)}, ${box.top.toFixed(1)})–(${box.right.toFixed(1)}, ${box.bottom.toFixed(1)})`,
      );
    }
  }

  /** The harbour opened by its sign: its full boards, the hut, Another. */
  async function openHarbour() {
    const where = `${phone ? "phone" : "desktop"} harbour`;
    const stage = () => world.querySelector<HTMLElement>(".town-in-place");
    // Its Close: the one every building shows (PlaceClose), named.
    const close = () =>
      host.querySelector<HTMLButtonElement>(
        ".town-in-place-chrome > .place-close",
      );
    controller.enter("shipyard", { from: "sign" });
    // Open, and settled where Town's camera settles once the Close has
    // measured the zoom controls it frames the harbour clear of (#1802).
    await until(
      () =>
        stage()?.dataset.level === "1" &&
        close()?.dataset.onBuilding !== undefined &&
        !controller.motion.moving,
      `${where}: the harbour opens and its Close is placed`,
    );
    place();
    await frame();
    check(
      world.querySelectorAll(
        ".town-in-place-control[data-look='board'] .town-pier-in",
      ).length ===
        shown + more,
      `${where}: not every lane has its full board`,
    );
    checkControls(where);
    const button = close();
    check(
      button?.getAttribute("aria-label") === "Close Shipyard",
      `${where}: no "Close Shipyard" button (${button?.getAttribute("aria-label")})`,
    );
    if (button) {
      await checkCloseAtBuilding(where, button);
      button.click();
    } else controller.stepTo(0);
    await until(
      () => stage() === null && !controller.motion.moving,
      `${where}: the harbour closes`,
    );
  }

  /**
   * The open harbour's Close stands at the drawn building
   * (townInPlaceCloseOn.ts, #1802): a 44 px target on a phone (30 px on a
   * desktop) just outside its top-right corner, 6 px right of the wall
   * level with the roof, else 6 px above the corner, never on the
   * building, its path or Town's zoom controls, which the building is
   * framed clear of. So it stands where the camera settled, then with the
   * building panned to two spots and zoomed, moving with it; with the
   * corner panned off screen, on the screen's edge nearest it, 12 px in.
   * Every time it is whole on screen and a press at its centre reaches it.
   * The camera ends where it settled.
   */
  async function checkCloseAtBuilding(where: string, close: HTMLElement) {
    const outline = world.querySelector<HTMLElement>(
      ".town-in-place .town-in-place-building",
    );
    const zoom = host.querySelector<HTMLElement>(".town-zoom");
    check(outline !== null, `${where}: the open harbour has no outline`);
    check(zoom !== null, `${where}: Town's zoom controls are not shown`);
    if (!outline || !zoom) return;
    const least = phone ? 44 : 30;
    const near = (a: number, b: number) => Math.abs(a - b) <= 1;
    const at = () => close.getBoundingClientRect();
    const building = () => outline.getBoundingClientRect();
    const rail = zoom.getBoundingClientRect();
    const lane = host
      .querySelector(".town-in-place-path")
      ?.getBoundingClientRect();
    const say = (what: string) =>
      `${where} ${what}: ${JSON.stringify({ building: building(), close: at(), zoom: rail, path: lane })}`;
    /** Whether a and b overlap, or come within `gap` px of each other. */
    const meets = (a: DOMRect, b: DOMRect, gap = 0) =>
      a.left < b.right + gap - 0.5 &&
      a.right > b.left - gap + 0.5 &&
      a.top < b.bottom + gap - 0.5 &&
      a.bottom > b.top - gap + 0.5;
    /**
     * A whole target, 12 px inside the screen, 6 px clear of the building's
     * path and the zoom controls, off the building, and a press at its
     * centre reaches it.
     */
    const target = (what: string) => {
      const box = at();
      check(
        box.width >= least && box.height >= least,
        say(`${what}, the Close is not a ${least} px button`),
      );
      check(
        box.left >= 12 - 0.5 &&
          box.top >= 12 - 0.5 &&
          box.right <= width - 12 + 0.5 &&
          box.bottom <= height - 12 + 0.5,
        say(`${what}, the Close is not 12 px inside the screen`),
      );
      check(
        !meets(box, rail, 6) && !(lane?.width && meets(box, lane, 6)),
        say(`${what}, the Close is not clear of the zoom controls and path`),
      );
      check(
        !meets(box, building()),
        say(`${what}, the Close covers the building`),
      );
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      check(
        hit === close || close.contains(hit),
        say(`${what}, a press on the Close hits ${describe(hit)}`),
      );
    };
    // As opened: the whole harbour framed clear of the zoom controls, and
    // the Close just outside its corner: beside the wall, else above it.
    {
      const b = building();
      check(
        !meets(b, rail),
        say("as opened, the zoom controls cover the harbour"),
      );
      const c = at();
      check(
        (near(c.left, b.right + 6) && near(c.top, b.top)) ||
          (near(c.right, b.right) && near(c.bottom, b.top - 6)),
        say("as opened, the Close is not just outside the top-right corner"),
      );
      target("as opened");
    }
    // Where the camera settled, as the world point at its focus.
    const focus = camera.focusPoint();
    const settled = { ...camera.toWorld(focus.x, focus.y), z: camera.z };
    // The building's top-right corner, in world pixels (the outline's own).
    const corner = {
      x:
        Number.parseFloat(outline.style.left) +
        Number.parseFloat(outline.style.width),
      y: Number.parseFloat(outline.style.top),
    };
    /** Frame the building's corner at screen (sx, sy) at zoom z. */
    const show = async (sx: number, sy: number, z: number) => {
      camera.jumpTo(
        corner.x - (sx - focus.x) / z,
        corner.y - (sy - focus.y) / z,
        z,
      );
      place();
      await frame();
    };
    let before: { building: DOMRect; close: DOMRect } | null = null;
    // Panned, then panned and zoomed: the corner well inside the screen,
    // below the path and above the zoom controls, so the Close stands
    // beside the wall, level with the roof, exactly.
    for (const [what, sx, sy, z] of [
      ["panned", width * 0.7, height * 0.25, settled.z],
      ["panned again", width * 0.55, height * 0.15, settled.z],
      ["zoomed", width * 0.6, height * 0.2, settled.z * 0.8],
    ] as const) {
      await show(sx, sy, z);
      const b = building();
      const c = at();
      check(
        near(b.right, sx) && near(b.top, sy),
        say(`${what}, the camera did not bring the corner to (${sx}, ${sy})`),
      );
      check(
        near(c.left, b.right + 6) && near(c.top, b.top),
        say(`${what}, the Close is not beside the building's top-right corner`),
      );
      // It moved as far as the building did.
      if (before)
        check(
          near(c.left - before.close.left, b.right - before.building.right) &&
            near(c.top - before.close.top, b.top - before.building.top),
          say(`${what}, the Close did not move with the building`),
        );
      before = { building: b, close: c };
      target(what);
    }
    // The corner past the screen's right edge, above the zoom controls: the
    // Close waits on that edge, 12 px in, still level with the roof.
    await show(width + 120, height * 0.2, settled.z);
    {
      const b = building();
      const c = at();
      check(
        b.right > width,
        say("panned off screen, the corner did not leave the screen"),
      );
      check(
        near(c.right, width - 12) && near(c.top, b.top),
        say("panned off screen, the Close is not on the nearest edge"),
      );
      // The building covers the screen's right edge there, so the Close
      // only stays within reach on it.
      const box = at();
      check(
        box.width >= least && box.height >= least,
        say(`panned off screen, the Close is not a ${least} px button`),
      );
      check(
        !meets(box, rail, 6) && !(lane?.width && meets(box, lane, 6)),
        say(
          "panned off screen, the Close is not clear of the zoom controls and path",
        ),
      );
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      check(
        hit === close || close.contains(hit),
        say(`panned off screen, a press on the Close hits ${describe(hit)}`),
      );
    }
    camera.jumpTo(settled.x, settled.y, settled.z);
    place();
    await frame();
  }

  /** The first lane's pier, walked, at the zoom the camera settles on. */
  async function walkPier() {
    const where = `${phone ? "phone" : "desktop"} pier ${released[0]}`;
    const stage = () => world.querySelector<HTMLElement>(".town-in-place");
    world.querySelector<HTMLButtonElement>(".town-harbour-board")!.click();
    await until(
      () =>
        stage()?.dataset.level === "2" &&
        world.querySelector(".town-pier-lamp") !== null &&
        world.querySelector(".town-pier-ship") !== null &&
        !controller.motion.moving,
      `${where}: the pier grows`,
    );
    place();
    await frame();
    const lamp = world.querySelector<HTMLElement>(".town-pier-lamp")!;
    const box = lamp.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x > width || y > height) {
      failures.push(`${where}: the lamp is off screen (${x}, ${y})`);
      return;
    }
    check(
      box.width >= 8 && box.height >= 3,
      `${where}: the lamp is ${box.width.toFixed(1)}×${box.height.toFixed(1)} px on screen`,
    );
    // Above every ship and the pier's art (the lighthouse's own transparent
    // control, over it to take presses, does not hide it).
    const above = () => {
      const stack = document.elementsFromPoint(x, y);
      const at = stack.indexOf(lamp);
      const hidden = stack
        .slice(0, Math.max(0, at))
        .find(
          (element) =>
            !element.matches(
              ".town-in-place-control[data-look='station'], .town-in-place-control[data-look='station'] *, .town-in-place-label",
            ),
        );
      return at < 0 ? "nothing" : hidden ? describe(hidden) : null;
    };
    const over = above();
    check(over === null, `${where}: ${over} covers the lamp`);
    checkControls(where);
    if (phone) {
      // The walked pier fills the screen's width (design D8).
      const pier = world
        .querySelector<HTMLElement>("[data-layer='pier']")!
        .getBoundingClientRect();
      check(
        pier.left >= -0.5 &&
          pier.right <= width + 0.5 &&
          pier.width >= width * 0.8,
        `${where}: the pier spans ${pier.left.toFixed(1)}–${pier.right.toFixed(1)} px of ${width}`,
      );
    }
    const ship = world.querySelector<HTMLElement>(
      ".town-in-place-control[data-look='ship']",
    )!;
    const kept = { left: ship.style.left, top: ship.style.top };
    ship.style.transition = "none";
    ship.style.left = `${Number.parseFloat(lamp.parentElement!.style.left) - 20}px`;
    ship.style.top = `${Number.parseFloat(lamp.parentElement!.style.top) - 10}px`;
    await frame();
    const covered = above();
    check(
      covered === null,
      `${where}: a ship over it covers the lamp (${covered})`,
    );
    Object.assign(ship.style, kept);
    ship.style.transition = "";

    // A second read ships a release while the pier is open.
    shipped = true;
    await shipyardStore.read();
    const launched = () =>
      world.querySelector<HTMLElement>(
        "[data-control='ship:9001'] .town-pier-ship",
      );
    await until(() => launched() !== null, `${where}: the new ship moors`);
    const ship9 = launched()!;
    check(ship9.dataset.arriving === "true", `${where}: it does not launch`);
    check(ship9.dataset.new === "true", `${where}: it is not the latest`);
    const motion = getComputedStyle(ship9);
    if (reduce) {
      check(
        motion.animationName === "none",
        `${where}: reduced motion still animates ${motion.animationName}`,
      );
      check(
        motion.outlineStyle === "solid",
        `${where}: reduced motion leaves the new release unmarked`,
      );
    } else
      check(
        motion.animationName === "town-pier-launch",
        `${where}: the new release does not launch (${motion.animationName})`,
      );
    check(
      world
        .querySelector(".town-pier-announce")
        ?.textContent?.includes("v9.0.0 released.") === true,
      `${where}: the release is not announced`,
    );
  }
}

const describe = (element: Element | null) =>
  element
    ? `${element.tagName.toLowerCase()}.${[...element.classList].join(".")}`
    : "nothing";

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify(failures.slice(0, 30)),
    }),
  );
