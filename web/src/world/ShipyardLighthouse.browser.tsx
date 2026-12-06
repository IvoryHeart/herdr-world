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
import "../styles/tokens.css";
import "../styles/base.css";
import "./town/town.css";

// Town's harbour in real Chrome with its real CSS (#1148): every lane's
// lighthouse lamp is the topmost thing where it shines, at the camera's
// widest, home and closest zoom, on a phone and a desktop, even with a ship
// pushed over it (a release sailing in passes the pier head). With `walk`
// (#1594) the harbour opens instead and the first lane's pier is walked: at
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
  const stage = document.createElement("div");
  stage.style.cssText = "position:fixed;inset:0;overflow:hidden";
  const world = document.createElement("div");
  world.className = "town-world";
  // The open place's chrome (its path and Close) is on screen, beside the
  // zoomed world, as in Town (TownCanvas.tsx), never scaled by the camera.
  const chrome = document.createElement("div");
  chrome.style.cssText = "position:absolute;inset:0;pointer-events:none";
  stage.append(world, chrome);
  document.body.append(stage);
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
  const place = () =>
    transform.place(
      width / 2 - camera.x * camera.z,
      height / 2 - camera.y * camera.z,
      camera.z,
    );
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
        createPortal(createElement(TownInPlaceChrome, { controller }), chrome),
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
    controller.enter("shipyard", { from: "sign" });
    await until(
      () => stage()?.dataset.level === "1" && !controller.motion.moving,
      `${where}: the harbour opens`,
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
    // Its Close: the one every building shows (PlaceClose), named, at the
    // top right of the open harbour, on screen, and it closes the harbour.
    const close = chrome.querySelector<HTMLButtonElement>(
      ".town-in-place-chrome > .place-close",
    );
    check(
      close?.getAttribute("aria-label") === "Close Shipyard",
      `${where}: no "Close Shipyard" button (${close?.getAttribute("aria-label")})`,
    );
    if (close) {
      const box = close.getBoundingClientRect();
      const least = phone ? 44 : 30;
      check(
        box.width >= least &&
          box.height >= least &&
          box.right <= width &&
          width - box.right <= 24 &&
          box.top >= 0 &&
          box.top <= 24,
        `${where}: the Close is not a ${least} px button at the top right (${box.left.toFixed(1)}, ${box.top.toFixed(1)}, ${box.width}×${box.height})`,
      );
      close.click();
    } else controller.stepTo(0);
    await until(
      () => stage() === null && !controller.motion.moving,
      `${where}: the harbour closes`,
    );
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
