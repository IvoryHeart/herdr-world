import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  contrast,
  createTownFrameCache,
  townCloseup,
  type TownCloseupPose,
  townCloseupFrame,
  townCloseupKey,
  townArtSharp,
  townCrispZoom,
  townPortraitIsCloseup,
} from "./townCloseup";
import { townStubbleTones } from "./townCloseupStubble";
import { TOWN_AGENT_SCALE } from "./townSprites";
import { townCharacter, townShade } from "./townSprites";
import {
  townLookFor,
  type TownAccessory,
  type TownLook,
  type TownOutfit,
} from "../spatial/look";

/** A canvas stand-in that records every filled rectangle and its colour. */
class RecordingCanvas {
  width = 0;
  height = 0;
  readonly fills: string[] = [];
  getContext() {
    const fills = this.fills;
    const context = {
      fillStyle: "",
      fillRect(x: number, y: number, w: number, h: number) {
        fills.push(`${context.fillStyle} ${x},${y},${w},${h}`);
      },
    };
    return new Proxy(context, {
      get: (target, key) =>
        key in target ? target[key as keyof typeof target] : () => {},
      set: (target, key, value) => {
        (target as Record<string | symbol, unknown>)[key] = value;
        return true;
      },
    });
  }
}

const realDocument = globalThis.document;
beforeAll(() => {
  globalThis.document = {
    createElement: () => new RecordingCanvas(),
  } as unknown as Document;
});
afterAll(() => {
  globalThis.document = realDocument;
});

/** The frame's size and every rectangle painted for it, outline included. */
const paintsOf = (draw: () => unknown) => {
  const created: RecordingCanvas[] = [];
  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => {
      const canvas = new RecordingCanvas();
      created.push(canvas);
      return canvas;
    },
  } as unknown as Document;
  try {
    const result = draw() as RecordingCanvas;
    return {
      size: [result.width, result.height],
      fills: created.flatMap((canvas) => canvas.fills),
      // The frame as painted, before its outline (the first canvas made).
      body: created[0]?.fills ?? [],
    };
  } finally {
    globalThis.document = previous;
  }
};

const base: TownLook = {
  skin: "#e3ad80",
  hair: "#5a3825",
  shirt: "#59a86b",
  pants: "#2e3447",
  style: 0,
};

let lookSerial = 0;
/** A look today's (cached) painter has not seen, so it paints afresh. */
const fresh = (look: TownLook): TownLook => ({
  ...look,
  // A distinct pants shade per call defeats townCharacter's cache only.
  pants: `#2e34${((lookSerial += 1) % 256).toString(16).padStart(2, "0")}`,
});

const both = (look: TownLook) => {
  const unique = fresh(look);
  return {
    today: paintsOf(() => townCharacter(unique, "down", 0, "stand", false)),
    closeup: paintsOf(() => townCloseup(unique, "down", 0, "stand", false)),
  };
};

const colourSet = (fills: string[]) =>
  new Set(fills.map((fill) => fill.split(" ")[0]));
/** Where a frame was painted, whatever the colours. */
const shape = (fills: string[]) =>
  fills.map((fill) => fill.split(" ")[1]).join("|");

test("every hair style, outfit and accessory renders at both sizes from one look", () => {
  const plain = both(base);
  expect(plain.today.size).toEqual([14, 20]);
  expect(plain.closeup.size).toEqual([56, 80]);
  const distinct = (look: TownLook) => {
    const drawn = both(look);
    expect(drawn.today.size).toEqual([14, 20]);
    expect(drawn.closeup.size).toEqual([56, 80]);
    return drawn;
  };
  const closeupShapes = new Set<string>();
  for (const style of [0, 1, 2, 3, 4] as const) {
    const look = { ...base, style };
    const drawn = distinct(look);
    closeupShapes.add(shape(drawn.closeup.fills));
    const today = colourSet(drawn.today.fills);
    const closeup = colourSet(drawn.closeup.fills);
    const mark =
      style === 2
        ? townShade(base.shirt, -0.42)
        : style === 4
          ? townShade(base.hair, 0.1)
          : base.hair;
    expect(today.has(mark)).toBe(true);
    // Up close, shaved hair is stubble: a tone between the skin and the hair.
    expect(closeup.has(style === 4 ? townStubbleTones(base).tone : mark)).toBe(
      true,
    );
  }
  // Five hair styles, five different close-ups.
  expect(closeupShapes.size).toBe(5);

  const outfitMarks: Record<TownOutfit, string> = {
    shirt: base.shirt,
    hoodie: townShade(base.shirt, 0.25),
    coat: "#eef0ea",
    dress: base.shirt,
    captain: "#1f2a44",
  };
  const outfitShapes = new Set<string>();
  for (const outfit of Object.keys(outfitMarks) as TownOutfit[]) {
    const drawn = distinct({ ...base, outfit });
    expect(colourSet(drawn.today.fills).has(outfitMarks[outfit])).toBe(true);
    expect(colourSet(drawn.closeup.fills).has(outfitMarks[outfit])).toBe(true);
    outfitShapes.add(shape(drawn.closeup.fills));
  }
  expect(outfitShapes.size).toBe(5);

  const accessoryMarks: Record<Exclude<TownAccessory, "none">, string> = {
    glasses: "#2a2a2a",
    headset: "#30343c",
    scarf: "#d9644a",
    badge: "#ffd166",
    pencil: "#e0b33c",
  };
  const none = colourSet(
    distinct({ ...base, accessory: "none" }).closeup.fills,
  );
  for (const [accessory, mark] of Object.entries(accessoryMarks)) {
    expect(none.has(mark)).toBe(false);
    const drawn = distinct({
      ...base,
      accessory: accessory as TownAccessory,
    });
    expect(colourSet(drawn.today.fills).has(mark)).toBe(true);
    expect(colourSet(drawn.closeup.fills).has(mark)).toBe(true);
  }
});

/** Each art pixel a frame's fills cover, and the colour painted last on it. */
const raster = (fills: string[]) => {
  const pixels = new Map<string, string>();
  for (const fill of fills) {
    const [colour, rect] = fill.split(" ");
    const [x, y, w, h] = rect!.split(",").map(Number) as [
      number,
      number,
      number,
      number,
    ];
    for (let row = y; row < y + h; row += 1)
      for (let col = x; col < x + w; col += 1)
        pixels.set(`${col},${row}`, colour!);
  }
  return pixels;
};

/** The width of each row a bun adds above the crown of the same look without it. */
const bunRows = (
  look: TownLook,
  dir: "down" | "up" | "left" | "right",
  pose: TownCloseupPose,
  frame = 0,
) => {
  const paint = (style: TownLook["style"]) =>
    raster(
      paintsOf(() => townCloseup({ ...look, style }, dir, frame, pose, false))
        .body,
    );
  const without = paint(0);
  const withBun = paint(3);
  const rowOf = (key: string) => Number(key.split(",")[1]);
  const crown = Math.min(...[...without.keys()].map(rowOf));
  const widths = new Map<number, number>();
  for (const key of withBun.keys()) {
    const row = rowOf(key);
    if (row < crown) widths.set(row, (widths.get(row) ?? 0) + 1);
  }
  return [...widths.keys()]
    .sort((a, b) => a - b)
    .map((row) => widths.get(row)!);
};

test("the bun is a round knot about 12 art pixels across in every direction and pose", () => {
  for (const dir of ["down", "up", "left", "right"] as const)
    for (const pose of [
      "stand",
      "sit",
      "scratch",
      "carry",
      "slump",
      "read",
      "letter",
      "sleep",
    ] as const)
      for (const frame of [0, 1]) {
        const rows = bunRows(base, dir, pose, frame);
        // Not a flat band: it rises several rows above the crown, narrow at
        // the top, widening to 12 and never pinching in on the way down to
        // its widest row.
        expect(rows.length).toBeGreaterThanOrEqual(5);
        expect(Math.max(...rows)).toBe(12);
        expect(rows[0]!).toBeLessThanOrEqual(6);
        const widest = rows.indexOf(12);
        for (let i = 1; i <= widest; i += 1)
          expect(rows[i]!).toBeGreaterThan(rows[i - 1]!);
      }
  // It is shaded where it sits on the crown, apart from the rest of the hair.
  const front = raster(
    paintsOf(() =>
      townCloseup({ ...base, style: 3 }, "down", 0, "stand", false),
    ).body,
  );
  const plain = raster(
    paintsOf(() =>
      townCloseup({ ...base, style: 0 }, "down", 0, "stand", false),
    ).body,
  );
  const dark = townShade(base.hair, -0.25);
  const rim = [...front].filter(
    ([key, colour]) => colour === dark && plain.get(key) !== dark,
  );
  expect(rim.length).toBeGreaterThanOrEqual(8);
  // A captain's cap covers the crown, so the bun stays under it.
  for (const dir of ["down", "up", "right"] as const)
    expect(bunRows({ ...base, outfit: "captain" }, dir, "stand")).toEqual([]);
  // Asleep the cap is off, so a captain's bun still shows, the same knot.
  const asleep = bunRows({ ...base, outfit: "captain" }, "down", "sleep");
  expect(asleep.length).toBeGreaterThanOrEqual(5);
  expect(asleep).toEqual(bunRows(base, "down", "sleep"));
});

test("shaved hair reads as short stubble, not a dotted net, in every direction", () => {
  const looks: TownLook[] = [
    base,
    { ...base, skin: "#f2c9a0", hair: "#2b2026" },
    { ...base, skin: "#8d5a3b", hair: "#2b2026" },
    { ...base, skin: "#f7d9bb", hair: "#e8c26a" },
  ];
  for (const look of looks) {
    const shaved = { ...look, style: 4 } as const;
    const { tone, soft, grain } = townStubbleTones(shaved);
    // Its tones sit between the skin and the hair, apart from both.
    expect(new Set([tone, soft, grain, look.skin, look.hair]).size).toBe(5);
    const stubbleTones = new Set([tone, soft, grain]);
    for (const [dir, pose] of [
      ["down", "stand"],
      ["up", "stand"],
      ["right", "stand"],
      ["down", "sit"],
      ["up", "slump"],
      ["right", "carry"],
      ["down", "sleep"],
    ] as const) {
      const pixels = raster(
        paintsOf(() => townCloseup(fresh(shaved), dir, 0, pose, false)).body,
      );
      const is = (x: number, y: number, colours: Set<string>) =>
        colours.has(pixels.get(`${x},${y}`) ?? "");
      const scalp = [...pixels]
        .filter(([, colour]) => stubbleTones.has(colour))
        .map(([key]) => key.split(",").map(Number) as [number, number]);
      // One solid shade over the scalp...
      expect(scalp.length).toBeGreaterThanOrEqual(80);
      const count = (colour: string) =>
        scalp.filter(([x, y]) => pixels.get(`${x},${y}`) === colour).length;
      expect(count(tone) / scalp.length).toBeGreaterThanOrEqual(0.6);
      // ...with a sparse grain whose specks never touch.
      const specks = scalp.filter(([x, y]) => is(x, y, new Set([grain])));
      expect(specks.length).toBeGreaterThan(0);
      expect(specks.length / scalp.length).toBeLessThanOrEqual(0.15);
      for (const [x, y] of specks)
        for (const [dx, dy] of [
          [-1, -1],
          [0, -1],
          [1, -1],
          [-1, 0],
          [1, 0],
          [-1, 1],
          [0, 1],
          [1, 1],
        ] as const)
          expect(is(x + dx, y + dy, new Set([grain]))).toBe(false);
      // No checkerboard anywhere on it: that reads as a net cap.
      for (const [x, y] of scalp) {
        const block = [
          pixels.get(`${x},${y}`),
          pixels.get(`${x + 1},${y}`),
          pixels.get(`${x},${y + 1}`),
          pixels.get(`${x + 1},${y + 1}`),
        ];
        if (block.some((colour) => !stubbleTones.has(colour ?? ""))) continue;
        const checker =
          block[0] === block[3] &&
          block[1] === block[2] &&
          block[0] !== block[1];
        expect(checker).toBe(false);
      }
      // No loose dots: every stubble pixel touches more stubble.
      for (const [x, y] of scalp)
        expect(
          [
            [x - 1, y],
            [x + 1, y],
            [x, y - 1],
            [x, y + 1],
          ].some(([nx, ny]) => is(nx!, ny!, stubbleTones)),
        ).toBe(true);
    }
    // It stays apart from the cap style: none of the cap's colours, and the
    // cap shares none of the stubble's.
    const capped = colourSet(
      paintsOf(() =>
        townCloseup(fresh({ ...look, style: 2 }), "down", 0, "stand", false),
      ).body,
    );
    for (const colour of stubbleTones) expect(capped.has(colour)).toBe(false);
  }
});

test("a carrying arm reads against the jacket from every side, the captain's navy too", () => {
  const tops: Record<TownOutfit, string> = {
    shirt: base.shirt,
    hoodie: base.shirt,
    coat: "#eef0ea",
    dress: base.shirt,
    captain: "#1f2a44",
  };
  const bodyOf = (look: TownLook, dir: "down" | "up" | "left" | "right") =>
    paintsOf(() => townCloseup(look, dir, 0, "carry", false)).body;
  for (const outfit of Object.keys(tops) as TownOutfit[]) {
    const look = fresh({ ...base, outfit });
    // From the side the raised near arm crosses the shoulder below the chin
    // (art x 24-31, y 28-35; canvas pixels sit 4 in for the outline). Each
    // of its pixels stands out from the jacket around it.
    const side = raster(bodyOf(look, "right"));
    for (let x = 28; x < 36; x += 1)
      for (let y = 32; y < 40; y += 1) {
        const colour = side.get(`${x},${y}`)!;
        expect(colour).not.toBe(tops[outfit]);
        expect(contrast(colour, tops[outfit])).toBeGreaterThanOrEqual(1.5);
      }
    // Facing left is the same frame mirrored.
    expect(bodyOf(look, "left")).toEqual(bodyOf(look, "right"));
    // Front and back, the raised arms stand clear of the head and jacket
    // above the shoulders (art y 16-31), so they read against the ground.
    for (const dir of ["down", "up"] as const) {
      const pixels = raster(bodyOf(look, dir));
      for (let y = 20; y < 36; y += 1) {
        expect(pixels.has(`8,${y}`)).toBe(true);
        expect(pixels.has(`12,${y}`)).toBe(false);
        expect(pixels.has(`43,${y}`)).toBe(false);
        expect(pixels.has(`47,${y}`)).toBe(true);
      }
    }
  }
  // Only a dark top changes: the captain's arm is the jacket's lit tone, every
  // other outfit keeps the sleeve's shade.
  const armOf = (outfit: TownOutfit) =>
    raster(bodyOf(fresh({ ...base, outfit }), "right")).get("30,34");
  expect(armOf("captain")).toBe(townShade("#1f2a44", 0.25));
  expect(armOf("coat")).toBe(townShade("#eef0ea", -0.28));
  expect(armOf("shirt")).toBe(townShade(base.shirt, -0.28));
});

test("a look derived from its identity keeps a shirt and no accessory up close", () => {
  for (const key of ["agent-1", "agent-2", "reviewer", "builder"]) {
    const look = townLookFor(key);
    const drawn = colourSet(
      paintsOf(() => townCloseup(look, "down", 0, "stand", false)).fills,
    );
    expect(drawn.has(look.shirt)).toBe(true);
    expect(drawn.has(look.skin)).toBe(true);
    // (Two shirts share a colour with the scarf and the pencil.)
    for (const accessory of [
      "#2a2a2a",
      "#30343c",
      "#d9644a",
      "#ffd166",
      "#e0b33c",
    ])
      if (accessory !== look.shirt) expect(drawn.has(accessory)).toBe(false);
    // Its missing fields fall back as today's character does.
    expect(
      paintsOf(() => townCloseup(look, "down", 0, "stand", false)).fills,
    ).toEqual(
      paintsOf(() =>
        townCloseup(
          { ...look, outfit: "shirt", accessory: "none" },
          "down",
          0,
          "stand",
          false,
        ),
      ).fills,
    );
  }
});

test("every pose, direction, walking and typing frame and blink keeps the footprint", () => {
  const look: TownLook = { ...base, outfit: "coat", accessory: "glasses" };
  for (const dir of ["down", "up", "left", "right"] as const)
    for (const pose of [
      "stand",
      "sit",
      "scratch",
      "carry",
      "slump",
      "read",
      "letter",
    ] as const)
      for (const frame of [0, 1, 2, 3])
        for (const blink of [false, true]) {
          const canvas = townCloseup(look, dir, frame, pose, blink);
          expect([canvas.width, canvas.height]).toEqual([56, 80]);
        }
  const walk = [0, 1, 2, 3].map(
    (frame) =>
      paintsOf(() => townCloseup(look, "down", frame, "stand", false)).fills,
  );
  expect(walk[1]).not.toEqual(walk[0]);
  expect(walk[3]).not.toEqual(walk[1]);
  const typing = [0, 1].map(
    (frame) =>
      paintsOf(() => townCloseup(look, "down", frame, "sit", false)).fills,
  );
  expect(typing[1]).not.toEqual(typing[0]);
  const open = paintsOf(() => townCloseup(look, "down", 0, "sit", false));
  const shut = paintsOf(() => townCloseup(look, "down", 0, "sit", true));
  expect(shut.fills).not.toEqual(open.fills);
  // Sleep lies along the floor; the caller colours the blanket and envelope.
  const sleep = paintsOf(() =>
    townCloseup(look, "down", 0, "sleep", false, { blanket: "#123456" }),
  );
  expect(sleep.size).toEqual([80, 56]);
  expect(colourSet(sleep.fills).has("#123456")).toBe(true);
  const letter = paintsOf(() =>
    townCloseup(look, "down", 0, "letter", false, { envelope: "#abcdef" }),
  );
  expect(colourSet(letter.fills).has("#abcdef")).toBe(true);
  // A size draws each art pixel as size × size canvas pixels.
  const large = townCloseup(look, "down", 0, "stand", false, { size: 3 });
  expect([large.width, large.height]).toEqual([168, 240]);
  // The close-up covers today's character: 4 art pixels per pixel.
  expect(56 * (TOWN_AGENT_SCALE / 4)).toBeCloseTo(14 * TOWN_AGENT_SCALE);
  // Shared frames are cached by look, pose, direction, frame and blink.
  expect(townCloseupFrame(look, "down", 0, "stand", false)).toBe(
    townCloseupFrame({ ...look }, "down", 0, "stand", false),
  );
  expect(townCloseupKey(look, "down", 0, "stand", true)).not.toBe(
    townCloseupKey(look, "down", 0, "stand", false),
  );
});

test("the frame cache is bounded, keeps frames in use and evicts the rest", () => {
  const evicted: string[] = [];
  const cache = createTownFrameCache<string>({
    limit: 3,
    keep: 2,
    evict: (value) => evicted.push(value),
  });
  let made = 0;
  const get = (key: string) =>
    cache.get(key, () => {
      made += 1;
      return key;
    });
  get("a");
  get("b");
  get("c");
  get("a");
  expect(made).toBe(3);
  // Past the limit the least recently used frame goes first.
  get("d");
  expect(evicted).toEqual(["b"]);
  expect(cache.size).toBe(3);
  // Frames shown every tick stay; frames no longer shown go after `keep`.
  for (let i = 0; i < 3; i += 1) {
    get("d");
    cache.tick();
  }
  expect(evicted).toEqual(["b", "c", "a"]);
  expect(cache.size).toBe(1);
  cache.clear();
  expect(evicted).toEqual(["b", "c", "a", "d"]);
  expect(cache.size).toBe(0);
});

test("the crisp zoom puts whole canvas pixels under each art pixel when in range", () => {
  const art = TOWN_AGENT_SCALE / 4;
  // One art pixel covers 1.4 × zoom / 4 CSS pixels: whole at 20/7.
  expect(townCrispZoom(art, 1, 2.4, 2, 5)).toBeCloseTo(20 / 7);
  expect(townCrispZoom(art, 2, 3, 2, 5)).toBeCloseTo(20 / 7);
  expect(townCrispZoom(art, 2, 4.1, 2, 5)).toBeCloseTo(30 / 7);
  // The nearest crisp zoom lies outside the range: none.
  expect(townCrispZoom(art, 2, 4, 2, 4)).toBeNull();
  expect(townCrispZoom(art, 2, 2.05, 2, 5)).toBeNull();
  expect(townCrispZoom(art, 1.5, 2, 2, 5)).toBeNull();
  expect(townCrispZoom(art, 1.5, 2, 1.75, 5)).toBeCloseTo(40 / 21);
  // A crisp zoom is its own nearest.
  expect(townCrispZoom(art, 1, 20 / 7, 2, 5)).toBeCloseTo(20 / 7);
  expect(townCrispZoom(art, 2, 20 / 7, 2, 5)).toBeCloseTo(20 / 7);
  // Generic over the art: Town's own pixels are crisp at whole zooms.
  expect(townCrispZoom(1, 1, 2.3, 1, 5)).toBe(2);
});

test("art is sampled nearest from 2 canvas pixels per art pixel, or on whole ones", () => {
  // The wide desk step rests at zoom 3.6: 2.52 canvas pixels per art pixel
  // at resolution 2, crisp zooms 15% or more away; it stays sharp.
  expect(townArtSharp(2.52)).toBe(true);
  expect(townArtSharp(2)).toBe(true);
  expect(townArtSharp(1)).toBe(true);
  // Shrinking below 2 between whole numbers it is smoothed (1.26: a 1x
  // screen at 3.6; nearest there draws uneven pixels).
  expect(townArtSharp(1.26)).toBe(false);
  expect(townArtSharp(1.75)).toBe(false);
  expect(townArtSharp(0.7)).toBe(false);
});

test("a portrait shows the close-up only where the screen keeps its art pixels", () => {
  // Scale: CSS pixels per pixel of today's character. A building's queue face
  // (24 x 34) and a reception entry (28 x 40) on a 1x screen keep today's
  // character; shrinking 56 x 80 to them drops every other art pixel.
  expect(townPortraitIsCloseup(1.7, 1)).toBe(false);
  expect(townPortraitIsCloseup(20 / 14, 1)).toBe(false);
  expect(townPortraitIsCloseup(2.2, 1)).toBe(false);
  // At Town's own switch (2 × TOWN_AGENT_SCALE device pixels) and above: the close-up.
  expect(townPortraitIsCloseup(2 * TOWN_AGENT_SCALE, 1)).toBe(true);
  expect(townPortraitIsCloseup(3, 1)).toBe(true);
  // The same boxes on a 2x screen show it.
  expect(townPortraitIsCloseup(1.7, 2)).toBe(true);
  expect(townPortraitIsCloseup(20 / 14, 2)).toBe(true);
  expect(townPortraitIsCloseup(1, 2)).toBe(false);
});
