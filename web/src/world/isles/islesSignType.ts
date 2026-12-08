/**
 * The civic places' sign lettering in the prototype's faces: a bold sans
 * (WAREHOUSE, BUS), spaced capitals (POST OFFICE) and a spaced serif
 * (LIBRARY, APARTMENTS). The face is drawn once on a canvas and read back
 * as a grid of cells, which islesCivicArt.ts `letters` builds as blocks, so
 * a sign stays geometry: it fades, cuts and merges with its building. With
 * no canvas (a test, a worker) a sign keeps its block letters.
 */

export type IslesSignFace = "sans" | "caps" | "serif";

/** Rows of cells a capital stands: fine enough for the face to read. */
export const ISLES_SIGN_ROWS = 16;

const FONTS: Record<IslesSignFace, { font: string; spacing: string }> = {
  sans: {
    font: '800 64px system-ui, "Helvetica Neue", Arial, sans-serif',
    spacing: "2px",
  },
  caps: {
    font: '700 64px system-ui, "Helvetica Neue", Arial, sans-serif',
    spacing: "12px",
  },
  serif: {
    font: '700 64px Georgia, "Times New Roman", serif',
    spacing: "10px",
  },
};

/** A filled rectangle of cells: column, row (from the top), width, height. */
export type IslesSignRect = { x: number; y: number; w: number; h: number };

/**
 * A grid's filled cells as few rectangles: each row's runs, a run joined
 * with the same run on the rows below it.
 */
export function islesSignRects(
  grid: readonly (readonly boolean[])[],
): IslesSignRect[] {
  const open = new Map<string, IslesSignRect>();
  const rects: IslesSignRect[] = [];
  grid.forEach((row, y) => {
    const runs: [number, number][] = [];
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const start = x;
      while (x + 1 < row.length && row[x + 1]) x++;
      runs.push([start, x - start + 1]);
    }
    const next = new Map<string, IslesSignRect>();
    for (const [x, w] of runs) {
      const key = `${x}:${w}`;
      const above = open.get(key);
      if (above) {
        above.h += 1;
        next.set(key, above);
      } else {
        const rect = { x, y, w, h: 1 };
        rects.push(rect);
        next.set(key, rect);
      }
    }
    open.clear();
    for (const [key, rect] of next) open.set(key, rect);
  });
  return rects;
}

const grids = new Map<string, boolean[][] | null>();

/**
 * `text` in `face` as a grid of cells, ISLES_SIGN_ROWS rows from the top
 * of its capitals to its baseline; null without a canvas.
 */
export function islesSignGrid(
  text: string,
  face: IslesSignFace,
): boolean[][] | null {
  const key = `${face}:${text}`;
  if (grids.has(key)) return grids.get(key)!;
  const grid = draw(text, face);
  grids.set(key, grid);
  return grid;
}

function draw(text: string, face: IslesSignFace): boolean[][] | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const { font, spacing } = FONTS[face];
  context.font = font;
  context.letterSpacing = spacing;
  const width = Math.ceil(context.measureText(text).width) + 16;
  canvas.width = width;
  canvas.height = 96;
  // Resizing resets the context.
  context.font = font;
  context.letterSpacing = spacing;
  context.fillStyle = "#000";
  context.textBaseline = "alphabetic";
  context.fillText(text, 8, 80);
  const { data } = context.getImageData(0, 0, width, 96);
  const ink = (x: number, y: number) => data[(y * width + x) * 4 + 3]! > 127;
  // The ink's box: the capitals' top to the baseline, first to last stroke.
  let top = 96;
  let bottom = -1;
  let left = width;
  let right = -1;
  for (let y = 0; y < 96; y++)
    for (let x = 0; x < width; x++)
      if (ink(x, y)) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
  if (bottom < top) return null;
  const size = (bottom - top + 1) / ISLES_SIGN_ROWS;
  const columns = Math.max(1, Math.round((right - left + 1) / size));
  const grid: boolean[][] = [];
  for (let row = 0; row < ISLES_SIGN_ROWS; row++) {
    const cells: boolean[] = [];
    for (let column = 0; column < columns; column++) {
      // A cell is filled when most of its pixels are.
      const x0 = Math.floor(left + column * size);
      const x1 = Math.max(x0 + 1, Math.floor(left + (column + 1) * size));
      const y0 = Math.floor(top + row * size);
      const y1 = Math.max(y0 + 1, Math.floor(top + (row + 1) * size));
      let filled = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) if (ink(x, y)) filled++;
      cells.push(filled * 2 >= (x1 - x0) * (y1 - y0));
    }
    grid.push(cells);
  }
  return grid;
}
