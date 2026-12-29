/**
 * The part of a browser canvas Town's sprite code draws with, kept as pixels
 * and written as SVG, so the Herdr app layout's pictures are Town's own.
 */
type Pixel = [red: number, green: number, blue: number, alpha: number];
type Pattern = { tile: PixelCanvas };

const EDGE = 0.004;

export class PixelCanvas {
  pixels: (Pixel | null)[];
  readonly #context = new PixelContext(this);
  #width: number;
  #height: number;
  constructor(width: number, height: number) {
    this.#width = width;
    this.#height = height;
    this.pixels = this.#blank();
  }
  #blank() {
    return Array<Pixel | null>(this.#width * this.#height).fill(null);
  }
  get width() {
    return this.#width;
  }
  set width(width) {
    this.#width = width;
    this.pixels = this.#blank();
  }
  get height() {
    return this.#height;
  }
  set height(height) {
    this.#height = height;
    this.pixels = this.#blank();
  }
  getContext() {
    return this.#context;
  }
  toDataURL() {
    return pixelSvg(this);
  }
}

function colour(value: string): Pixel {
  if (value.startsWith("#")) {
    const n = Number.parseInt(value.slice(1, 7), 16);
    return [n >> 16, (n >> 8) & 255, n & 255, 1];
  }
  const [red, green, blue, alpha = 1] = (value.match(/[\d.]+/g) ?? []).map(
    Number,
  );
  return [red ?? 0, green ?? 0, blue ?? 0, alpha];
}

class PixelContext {
  fillStyle: string | Pattern = "#000000";
  globalCompositeOperation = "source-over";
  #at = { x: 0, y: 0, flip: false };
  #saved: { x: number; y: number; flip: boolean }[] = [];
  constructor(readonly canvas: PixelCanvas) {}
  save() {
    this.#saved.push({ ...this.#at });
  }
  restore() {
    this.#at = this.#saved.pop() ?? this.#at;
  }
  translate(x: number, y: number) {
    this.#at.x += this.#at.flip ? -x : x;
    this.#at.y += y;
  }
  /** Town only ever mirrors a sprite. */
  scale(x: number) {
    if (x < 0) this.#at.flip = !this.#at.flip;
  }
  createPattern(tile: PixelCanvas): Pattern {
    return { tile };
  }
  #put(x: number, y: number, over: Pixel | null) {
    const { width, height, pixels } = this.canvas;
    const px = this.#at.flip ? this.#at.x - x - 1 : this.#at.x + x;
    const py = this.#at.y + y;
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const i = py * width + px;
    const under = pixels[i] ?? null;
    if (this.globalCompositeOperation === "source-in") {
      pixels[i] =
        under && over ? [over[0], over[1], over[2], over[3] * under[3]] : null;
      return;
    }
    if (!over || !over[3]) return;
    if (!under || over[3] === 1) {
      pixels[i] = [...over];
      return;
    }
    const alpha = over[3] + under[3] * (1 - over[3]);
    const mix = (k: 0 | 1 | 2) =>
      (over[k] * over[3] + under[k] * under[3] * (1 - over[3])) / alpha;
    pixels[i] = [mix(0), mix(1), mix(2), alpha];
  }
  fillRect(x: number, y: number, w: number, h: number) {
    const fill = this.fillStyle;
    const plain = typeof fill === "string" ? colour(fill) : null;
    for (let b = Math.round(y); b < Math.round(y + h); b += 1)
      for (let a = Math.round(x); a < Math.round(x + w); a += 1)
        if (plain) this.#put(a, b, plain);
        else {
          const { tile } = fill as Pattern;
          const row = (b % tile.height) * tile.width;
          this.#put(a, b, tile.pixels[row + (a % tile.width)] ?? null);
        }
  }
  clearRect(x: number, y: number, w: number, h: number) {
    const { width, height, pixels } = this.canvas;
    for (let b = Math.max(0, y); b < Math.min(height, y + h); b += 1)
      for (let a = Math.max(0, x); a < Math.min(width, x + w); a += 1)
        pixels[b * width + a] = null;
  }
  drawImage(image: PixelCanvas, x: number, y: number) {
    // A canvas may be drawn onto itself.
    const source = [...image.pixels];
    for (let b = 0; b < image.height; b += 1)
      for (let a = 0; a < image.width; a += 1)
        this.#put(a + x, b + y, source[b * image.width + a] ?? null);
  }
}

/** Town's code asks the page for its canvases. */
export function installCanvas() {
  Object.assign(globalThis, {
    document: { createElement: () => new PixelCanvas(300, 150) },
  });
}

const hex = (value: number) => Math.round(value).toString(16).padStart(2, "0");

/**
 * One path per colour, equal pixels merged into rectangles. The app draws an
 * SVG once at its natural size, so it is written `scale` times larger.
 */
export function pixelSvg(
  { width, height, pixels }: PixelCanvas,
  scale = Math.max(1, Math.min(4, Math.floor(1600 / width))),
) {
  const paths = new Map<string, string>();
  const done = new Uint8Array(width * height);
  const key = (i: number) => {
    const p = pixels[i];
    return p && p[3] > EDGE
      ? `#${hex(p[0])}${hex(p[1])}${hex(p[2])}|${+p[3].toFixed(3)}`
      : "";
  };
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const fill = key(i);
      if (done[i] || !fill) continue;
      let w = 1;
      while (x + w < width && !done[i + w] && key(i + w) === fill) w += 1;
      const same = (row: number) => {
        for (let a = 0; a < w; a += 1) {
          const j = row * width + x + a;
          if (done[j] || key(j) !== fill) return false;
        }
        return true;
      };
      let h = 1;
      while (y + h < height && same(y + h)) h += 1;
      for (let b = 0; b < h; b += 1)
        done.fill(1, i + b * width, i + b * width + w);
      paths.set(fill, `${paths.get(fill) ?? ""}M${x} ${y}h${w}v${h}h-${w}z`);
    }
  const drawn = [...paths].map(([fill, d]) => {
    const [paint, alpha] = fill.split("|");
    return `<path fill="${paint}"${alpha === "1" ? "" : ` fill-opacity="${alpha}"`} d="${d}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">${drawn.join("")}</svg>\n`;
}
