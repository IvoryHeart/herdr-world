/**
 * Draws the Herdr app layout's pictures (herdr/herdr-world/mods/world/art)
 * with Town's own painters, so both show the same buildings, people and
 * furniture. Run `bun run herdr-app:build` after changing Town's art; the
 * layout's test fails while a picture is out of date.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { installCanvas, PixelCanvas, pixelSvg } from "./canvas";

installCanvas();
// After the canvas: some of Town's modules draw while they load.
const sprites = await import("../../web/src/world/town/townSprites");
const { townRandom } = await import("../../web/src/world/spatial/look");
const { TOWN_HOST_THEMES, paintTownFacade, paintTownRoof } = await import(
  "../../web/src/world/town/townPaint"
);
const harbour = await import("../../web/src/world/town/townHarbourArt");
const post = await import("../../web/src/world/town/townPostPaint");
const university = await import("../../web/src/world/town/townUniversityPaint");
const library = await import("../../web/src/world/town/townLibraryPaint");
const hall = await import("../../web/src/world/town/townLibraryHallPaint");
const { paintTownApartments } = await import(
  "../../web/src/world/town/townApartmentsPaint"
);
const { paintTownCenter } = await import(
  "../../web/src/world/town/townCenterPaint"
);
const { paintTownObservatory } = await import(
  "../../web/src/world/town/townObservatoryPaint"
);
const { paintTownLandObjects } = await import(
  "../../web/src/world/town/townLandscapePaint"
);

const ART = join(import.meta.dir, "../../herdr/herdr-world/mods/world/art");
const LAYOUT_PICTURE = "../../../layouts/world";

type Rect = (
  colour: string,
  x: number,
  y: number,
  w: number,
  h: number,
) => void;
const pixels = (drawn: unknown) => drawn as PixelCanvas;
const context = (canvas: PixelCanvas) =>
  canvas.getContext() as unknown as CanvasRenderingContext2D;
function draw(
  w: number,
  h: number,
  paint: (rect: Rect, on: PixelCanvas) => void,
) {
  const canvas = new PixelCanvas(w, h);
  const g = canvas.getContext();
  paint((colour, x, y, width, height) => {
    g.fillStyle = colour;
    g.fillRect(x, y, width, height);
  }, canvas);
  return canvas;
}
const stack = (...parts: PixelCanvas[]) =>
  draw(
    Math.max(...parts.map((part) => part.width)),
    parts.reduce((sum, part) => sum + part.height, 0),
    (_rect, on) => {
      let y = 0;
      for (const part of parts) {
        on.getContext().drawImage(part, 0, y);
        y += part.height;
      }
    },
  );

/** Every picture by its file name, without `.svg`. */
function layoutArt(): Map<string, string> {
  const art = new Map<string, string>();
  const save = (name: string, canvas: PixelCanvas, scale?: number) =>
    art.set(name, pixelSvg(canvas, scale));

  // ── People: one mask for each material, tinted by the layout, and the
  // shading and outline over them all.
  const materials = ["skin", "hair", "shirt", "pants"] as const;
  const black = Object.fromEntries(
    materials.map((part) => [part, "#000000"]),
  ) as Record<(typeof materials)[number], string>;
  for (const pose of ["sit", "stand"] as const)
    for (const style of [0, 1, 2, 3, 4] as const) {
      const person = (look: typeof black) =>
        pixels(
          sprites.townCharacter({ ...look, style }, "down", 0, pose, false),
        );
      const dark = person(black);
      const size = [dark.width, dark.height] as const;
      const lit = materials.map((part) =>
        person({ ...black, [part]: "#ffffff" }),
      );
      const masks = materials.map(() => new PixelCanvas(...size));
      const line = new PixelCanvas(...size);
      dark.pixels.forEach((pixel, i) => {
        if (!pixel) return;
        const gains = lit.map(
          (each) => ((each.pixels[i]?.[0] ?? 0) - pixel[0]) / 255,
        );
        const gain = Math.max(...gains);
        if (gain <= 0) {
          line.pixels[i] = pixel;
          return;
        }
        masks[gains.indexOf(gain)]!.pixels[i] = [0, 0, 0, 1];
        const shade = 1 - gain;
        if (shade > 0.01)
          line.pixels[i] = [
            Math.min(255, pixel[0] / shade),
            Math.min(255, pixel[1] / shade),
            Math.min(255, pixel[2] / shade),
            shade,
          ];
      });
      materials.forEach((part, k) => {
        if (masks[k]!.pixels.some(Boolean))
          save(`p-${pose}${style}-${part}`, masks[k]!);
      });
      save(`p-${pose}${style}-line`, line);
    }

  // ── The Office's furniture.
  const town = sprites.buildTownSprites();
  for (const [name, sprite] of Object.entries({
    chair: town.chair,
    laptop: town.lidOff,
    "laptop-shell": town.lidShell,
    papers: town.papers,
    counter: town.counter,
    mug: town.mug,
    cactus: town.cactus,
    plant: town.plant,
    sofa: town.sofa,
    coffee: town.coffee,
    cooler: town.cooler,
    "b-blocked": town.bubble.blocked,
    "b-ask": town.bubble.ask,
    "b-typing1": town.bubble.typing1,
    "b-done": town.bubble.done,
  }))
    save(name, pixels(sprite));
  // The desk: a mask in the desk's colour under its shading.
  const blue = pixels(town.tableSmall.blue);
  const red = pixels(town.tableSmall.red);
  const base = Number.parseInt(sprites.TOWN_DESK_COLORS.blue.slice(1), 16);
  const tint = [base >> 16, (base >> 8) & 255, base & 255] as const;
  const top = new PixelCanvas(blue.width, blue.height);
  const edge = new PixelCanvas(blue.width, blue.height);
  blue.pixels.forEach((pixel, i) => {
    const other = red.pixels[i];
    if (!pixel || !other) return;
    if ([0, 1, 2].every((k) => Math.abs(pixel[k]! - other[k]!) < 0.01)) {
      edge.pixels[i] = pixel;
      return;
    }
    top.pixels[i] = [0, 0, 0, 1];
    const f = pixel[0] / tint[0];
    const darker = Math.abs(f - pixel[1] / tint[1]) < 0.03 && f <= 1.01;
    const amount = darker ? f - 1 : (pixel[0] - tint[0]) / (255 - tint[0]);
    if (Math.abs(amount) > 0.01)
      edge.pixels[i] =
        amount < 0 ? [0, 0, 0, -amount] : [255, 255, 255, amount];
  });
  save("desk", top);
  save("desk-line", edge);
  save(
    "planks",
    draw(780, 480, (R) => {
      const random = townRandom(7);
      for (let row = 0; row < 120; row += 1) {
        for (let x = -((row * 9) % 26); x < 780; x += 26) {
          const v = (random() - 0.5) * 0.12;
          R(
            v < 0 ? `rgba(0,0,0,${-v})` : `rgba(255,255,255,${v})`,
            x,
            row * 4,
            26,
            3,
          );
          R("rgba(0,0,0,.2)", x, row * 4, 1, 3);
        }
        R("rgba(0,0,0,.13)", 0, row * 4 + 3, 780, 1);
      }
    }),
  );
  save(
    "tiles",
    draw(640, 96, (R) => {
      R("#d8d2c4", 0, 0, 640, 96);
      for (let y = 0; y < 96; y += 16)
        for (let x = ((y / 16) % 2) * 16; x < 640; x += 32)
          R("#cdc6b6", x, y, 16, 16);
    }),
  );
  save(
    "wall",
    draw(648, 32, (R) => {
      for (let x = 0; x < 648; x += 6) R("rgba(0,0,0,.045)", x, 6, 2, 18);
      R("rgba(0,0,0,.45)", 0, 24, 648, 8);
      R("#3a2f2b", 0, 0, 648, 5);
      R("#57483f", 0, 4, 648, 1);
      for (let k = 0; k < 11; k += 1) {
        const x = 26 + k * 54;
        if (k % 3 === 1) {
          R("#f4f6f7", x, 8, 26, 13);
          R("#9aa3ad", x, 21, 26, 1);
          R("#4f7cc9", x + 3, 11, 9, 1);
          R("#d9644a", x + 3, 14, 14, 1);
          R("#59a86b", x + 3, 17, 7, 1);
        } else {
          R("#57483f", x - 1, 7, 24, 16);
          R("#8fd0f2", x, 8, 22, 5);
          R("#a9ddf5", x, 13, 22, 5);
          R("#c8eaf9", x, 18, 22, 4);
          R("#ffffff", x + 4, 10, 6, 1);
          R("#ffffff", x + 3, 11, 9, 1);
          R("#57483f", x + 10, 8, 1, 14);
        }
      }
    }),
  );

  // ── The street: Town's buildings, two pixels to the pixel.
  const outside = (name: string, ...parts: unknown[]) =>
    save(name, stack(...parts.map(pixels)), 2);
  outside("house-university", university.paintTownUniversityHouse());
  outside("house-center", paintTownCenter(14));
  outside("house-observatory", paintTownObservatory());
  outside("house-post", post.paintTownPostHouse());
  outside("house-library", library.paintTownLibraryHouse());
  outside("house-warehouse", harbour.paintTownWarehouseHouse());
  // The Shipyard: a ship at its pier under the lighthouse.
  outside(
    "house-shipyard",
    draw(176, 96, (_rect, on) => {
      const g = on.getContext();
      const pier = harbour.paintTownPier(176, { x: 4, w: 40 }, [66, 104]);
      g.drawImage(pixels(pier), 0, 40);
      g.drawImage(pixels(harbour.paintTownLighthouse()), 144, 44);
      g.drawImage(pixels(harbour.paintShip("stable", "#5f80a3")), 54, 22);
    }),
  );
  outside("house-apartments", paintTownApartments());
  // A host's office: one mask of all that wears the roof's colour, tinted by
  // the layout, under a picture for each theme with the shading.
  TOWN_HOST_THEMES.forEach((theme, k) => {
    const building = {
      hostKey: `office ${k}`,
      x: 0,
      y: 0,
      w: 12,
      h: 4,
      barDoorX: 5.5,
    } as Parameters<typeof paintTownFacade>[0];
    const house = (colour: string) => {
      const look = { ...theme, roof: colour };
      const roof = pixels(paintTownRoof(building, look, false));
      const front = pixels(paintTownFacade(building, look));
      return draw(roof.width, roof.height + front.height - 4, (_rect, on) => {
        on.getContext().drawImage(front, 4, roof.height - 4);
        on.getContext().drawImage(roof, 0, 0);
      });
    };
    const [dark, lit, real] = [
      house("#000000"),
      house("#ffffff"),
      house(theme.roof),
    ];
    const mask = new PixelCanvas(dark.width, dark.height);
    const rest = new PixelCanvas(dark.width, dark.height);
    const tint = [1, 3, 5].map((at) =>
      Number.parseInt(theme.roof.slice(at, at + 2), 16),
    );
    dark.pixels.forEach((pixel, i) => {
      if (!pixel) return;
      const gain = ((lit.pixels[i]?.[0] ?? 0) - pixel[0]) / 255;
      if (gain <= 0.01) {
        rest.pixels[i] = pixel;
        return;
      }
      mask.pixels[i] = [0, 0, 0, 1];
      const over = 1 - gain;
      const colour = (n: 0 | 1 | 2) =>
        over > 0.01 ? Math.min(255, pixel[n] / over) : 0;
      if (over > 0.01) rest.pixels[i] = [colour(0), colour(1), colour(2), over];
      for (const n of [0, 1, 2] as const) {
        const seen = tint[n]! * gain + colour(n) * over;
        if (Math.abs(seen - real.pixels[i]![n]) > 4)
          throw new Error(`Town's roof is not its colour and a shade (${k})`);
      }
    });
    if (k === 0) save("house-office-roof", mask, 2);
    else if (art.get("house-office-roof") !== pixelSvg(mask, 2))
      throw new Error("the offices' roofs differ in shape");
    save(`house-office${k}`, rest, 2);
  });
  const plants = [
    ["tree0", "tree", 0],
    ["tree1", "tree", 1],
    ["pine", "pine", 0],
    ["shrub", "shrub", 1],
  ] as const;
  for (const [name, kind, variant] of plants) {
    const canvas = new PixelCanvas(48, 64);
    paintTownLandObjects(context(canvas), [
      { kind, x: 1, y: 2, variant } as Parameters<
        typeof paintTownLandObjects
      >[1][number],
    ]);
    save(name, canvas, 2);
  }
  save("letter", pixels(post.paintTownLetter(true)));

  // ── A band of wall for each building's inside, 40 pixels high.
  const band = (
    name: string,
    w: number,
    paint: (rect: Rect, on: PixelCanvas) => void,
  ) => save(name, draw(w, 40, paint), 3);
  band("band-library", 368, (_rect, on) =>
    hall.paintHallBand(
      context(on) as Parameters<typeof hall.paintHallBand>[0],
      368,
      40,
      true,
    ),
  );
  band("band-post", 368, (R, on) => {
    R("#a4553f", 0, 0, 368, 40);
    for (let y = 3; y < 40; y += 4) R("#7e3d2d", 0, y, 368, 1);
    R("#4f5a80", 0, 0, 368, 3);
    // Pigeonholes, a letter in some.
    for (let x = 14, k = 0; x < 360; x += 92, k += 1) {
      R("#6e4a2e", x, 7, 64, 28);
      for (let c = 0; c < 4; c += 1)
        for (let r = 0; r < 2; r += 1) {
          R("#3a281c", x + 2 + c * 15, 9 + r * 13, 14, 11);
          if ((c + r * 2 + k) % 3)
            on.getContext().drawImage(
              pixels(post.paintTownLetter(true)),
              x + 2 + c * 15,
              10 + r * 13,
            );
        }
    }
    R("#2a1c12", 0, 37, 368, 3);
  });
  band("band-observatory", 368, (R) => {
    R("#141b36", 0, 0, 368, 40);
    R("#1d2749", 0, 20, 368, 12);
    R("#2a3660", 0, 28, 368, 6);
    const random = townRandom(21);
    for (let k = 0; k < 90; k += 1) {
      const x = Math.floor(random() * 368);
      const y = Math.floor(random() * 28);
      R(k % 7 ? "rgba(255,250,230,.55)" : "#fff6d8", x, y, 1, 1);
      if (k % 23 === 0) {
        R("rgba(255,246,216,.4)", x - 1, y, 3, 1);
        R("rgba(255,246,216,.4)", x, y - 1, 1, 3);
      }
    }
    for (let x = 46; x < 368; x += 184) {
      R("#7a5a20", x - 10, 30, 28, 4);
      for (let k = 0; k < 16; k += 1) R("#e3aa3a", x + k, 26 - k, 6, 4);
      for (let k = 0; k < 16; k += 1) R("#ffd98a", x + k, 26 - k, 4, 1);
      R("#c9973a", x + 14, 7, 8, 6);
      R("#5b4535", x + 1, 30, 4, 8);
    }
    R("#7a5a20", 0, 35, 368, 5);
    R("#c9973a", 0, 35, 368, 2);
  });
  band("band-apartments", 368, (R) => {
    R("#d9b27c", 0, 0, 368, 40);
    for (let y = 5; y < 34; y += 6) R("#c79c66", 0, y, 368, 1);
    R("#f3e6cc", 0, 0, 368, 3);
    for (let x = 12, k = 0; x < 360; x += 46, k += 1) {
      // Lit and dark windows with their flower boxes, and a green door.
      if (k % 4 === 2) {
        R("#f3e6cc", x - 1, 8, 18, 29);
        R("#1d5a3a", x + 1, 10, 14, 27);
        R("#2f7a52", x + 3, 12, 10, 9);
        R("#ffd166", x + 12, 24, 1, 2);
        continue;
      }
      R("#8a5a34", x - 1, 9, 24, 16);
      R(k % 3 ? "#ffe39a" : "#39466e", x, 10, 22, 14);
      R("#8a5a34", x + 10, 10, 2, 14);
      R("#f3e6cc", x - 2, 25, 26, 2);
      R("#3f7a3a", x, 27, 22, 2);
      for (let f = 0; f < 5; f += 1)
        R(f % 2 ? "#d65c8e" : "#ffd166", x + 1 + f * 4, 26, 2, 1);
    }
    R("#8a6248", 0, 36, 368, 4);
  });
  band("band-university", 368, (R) => {
    R("#e4d9c2", 0, 0, 368, 40);
    R("#d0c3a6", 0, 0, 368, 2);
    for (let x = 12, k = 0; x < 360; x += 46, k += 1) {
      R("#d6c8aa", x + 26, 2, 6, 32);
      R("#ece3cf", x + 27, 2, 2, 32);
      if (k % 4 === 3) {
        R("#7a2e3a", x + 4, 4, 14, 22);
        R("#e8c75a", x + 8, 10, 6, 6);
        for (let f = 0; f < 3; f += 1) R("#7a2e3a", x + 4 + f * 5, 26, 4, 3);
        continue;
      }
      // An arched window.
      R("#34405a", x + 6, 7, 10, 1);
      R("#34405a", x + 4, 8, 14, 1);
      R("#34405a", x + 3, 9, 16, 18);
      R("#5a6a8c", x + 4, 10, 5, 7);
      R("#d6c8aa", x + 10, 7, 1, 20);
      R("#d6c8aa", x + 3, 17, 16, 1);
    }
    R("#6e4a2e", 0, 32, 368, 8);
    R("#8a6420", 0, 32, 368, 1);
    for (let x = 0; x < 368; x += 23) R("#5a3b24", x, 33, 1, 7);
  });
  band("band-center", 368, (R) => {
    R("#ece2c8", 0, 0, 368, 40);
    R("#cfc1a0", 0, 0, 368, 4);
    R("#e8c75a", 0, 4, 368, 1);
    for (let x = 0, k = 0; x < 368; x += 46, k += 1) {
      R("#cfc1a0", x + 2, 5, 10, 31);
      R("#fbf6e8", x + 4, 5, 3, 31);
      R("#9a8a6c", x + 1, 5, 12, 2);
      R("#9a8a6c", x + 1, 34, 12, 2);
      if (k % 2) {
        R("#b0443c", x + 20, 5, 16, 22);
        R("#e8c75a", x + 25, 12, 6, 6);
        R("#b0443c", x + 20, 27, 5, 3);
        R("#b0443c", x + 31, 27, 5, 3);
      } else {
        R("#9a8a6c", x + 19, 9, 18, 22);
        R("#ffe39a", x + 20, 10, 16, 20);
        R("#f2c46a", x + 20, 22, 16, 8);
        R("#9a8a6c", x + 27, 10, 2, 20);
      }
    }
    R("#9a8a6c", 0, 36, 368, 4);
  });
  band("band-shipyard", 368, (R, on) => {
    R("#8fc7ea", 0, 0, 368, 40);
    for (let x = 20; x < 368; x += 92) {
      R("#ffffffcc", x, 7, 26, 4);
      R("#ffffffcc", x + 6, 4, 13, 4);
    }
    R("#2f6f9f", 0, 22, 368, 18);
    R("#7fb3d9", 0, 22, 368, 1);
    for (let x = 0; x < 368; x += 23)
      R("#7fb3d9", x, 26 + ((x * 7) % 11), 9, 1);
    const g = on.getContext();
    g.drawImage(pixels(harbour.paintTownLighthouse()), 64, 8);
  });
  save(
    "band-warehouse",
    draw(460, 44, (R) => {
      R("#3b2a1c", 0, 0, 460, 44);
      for (let x = 0; x < 460; x += 12) {
        R("#33241a", x, 0, 1, 44);
        R("#4a3524", x + 1, 0, 1, 44);
      }
      R("#2a1c12", 0, 0, 460, 3);
      R("#6e4a2e", 0, 3, 460, 3);
      R("#9b6a3f", 0, 3, 460, 1);
      R("#2a1c12", 0, 6, 460, 1);
      for (let x = 40; x < 460; x += 92) {
        R("#1c1410", x, 7, 1, 6);
        R("#6b7280", x - 4, 13, 9, 2);
        R("#ffe39a", x - 2, 15, 5, 1);
        for (let y = 16; y < 44; y += 1) {
          const reach = 3 + (y - 15) * 0.75;
          for (let a = Math.floor(x - reach); a <= x + reach; a += 1)
            if ((a + y) % 2 === 0) R("rgba(255,209,102,.13)", a, y, 1, 1);
        }
      }
      R("#2a1c12", 0, 41, 460, 3);
    }),
  );

  // ── What stands in them.
  for (const readers of [1, 2, 3, 4, 6]) {
    const table = new PixelCanvas(60 + readers * 14, 26);
    hall.paintTable(
      context(table) as Parameters<typeof hall.paintTable>[0],
      table.width,
      Array.from({ length: readers }, () => true),
    );
    save(`table${readers}`, table);
  }
  save(
    "book",
    draw(5, 16, (R) => R("#000000", 0, 0, 5, 16)),
  );
  save(
    "book-line",
    draw(5, 16, (R) => {
      R("rgba(255,255,255,.25)", 0, 0, 1, 16);
      R("rgba(0,0,0,.3)", 4, 0, 1, 16);
      R("#e3aa3a", 0, 3, 5, 1);
      R("#e3aa3a", 0, 12, 5, 1);
    }),
  );
  for (const crate of [
    "ready",
    "failing",
    "waiting",
    "unknown",
    "draft",
  ] as const)
    art.set(`crate-${crate}`, harbour.townCrateUrl(crate));
  art.set("ship", harbour.townShipUrl("stable", "#5f80a3"));
  art.set("ship-next", harbour.townShipUrl("prerelease", "#877e50"));
  // A bed: its frame and pillow, over a blanket in the resident's colour.
  save(
    "bed",
    draw(34, 16, (R) => {
      R("#5b3a24", 0, 2, 2, 14);
      R("#5b3a24", 32, 6, 2, 10);
      R("#5b3a24", 0, 12, 34, 2);
      R("#fbf6e8", 2, 6, 9, 6);
    }),
  );
  save(
    "blanket",
    draw(34, 16, (R) => R("#000000", 11, 6, 21, 6)),
  );

  // ── The layout's picture: a street in Town.
  art.set(
    LAYOUT_PICTURE,
    pixelSvg(
      draw(480, 300, (R, on) => {
        const g = on.getContext();
        R("#8fc7ea", 0, 0, 480, 120);
        R("#5c9a48", 0, 110, 480, 190);
        R("#3a2f2b", 0, 0, 480, 18);
        for (const [k, x] of [4, 58, 112, 166, 220].entries())
          R(k ? "#5b4535" : "#ffd166", x, 4, 48, 10);
        R("#a98d5f", 0, 236, 480, 14);
        g.drawImage(pixels(university.paintTownUniversityHouse()), 4, 40);
        g.drawImage(pixels(paintTownObservatory()), 292, 40);
        g.drawImage(pixels(post.paintTownPostHouse()), 280, 200);
        g.drawImage(pixels(library.paintTownLibraryHouse()), 40, 200);
      }),
      1,
    ),
  );
  return art;
}

if (import.meta.main) {
  mkdirSync(ART, { recursive: true });
  const art = layoutArt();
  const file = (name: string) => join(ART, `${name}.svg`);
  const extra = readdirSync(ART).filter(
    (each) => each !== "mark.svg" && !art.has(each.replace(/\.svg$/, "")),
  );
  if (process.argv.includes("--check")) {
    const stale = [...art]
      .filter(
        ([name, svg]) =>
          !existsSync(file(name)) || readFileSync(file(name), "utf8") !== svg,
      )
      .map(([name]) => name);
    if (stale.length || extra.length) {
      console.error(
        `Out of date: ${[...stale, ...extra].join(", ")}; run bun run herdr-app:build`,
      );
      process.exit(1);
    }
  } else {
    for (const each of extra) rmSync(join(ART, each));
    for (const [name, svg] of art) writeFileSync(file(name), svg);
    console.info(`Drew ${art.size} pictures`);
  }
}
