// Town's colours and the few pure helpers every building uses.

/** Town's colours. */
export const C = {
  outline: "#1c1722",
  night: "#17120e",
  wood: "#5b4535",
  woodDark: "#3a2f2b",
  woodLight: "#7a6250",
  gold: "#ffd166",
  brass: "#e3aa3a",
  cream: "#fffaf0",
  paper: "#f4ecd6",
  paperDim: "#d9cba6",
  ink: "#2a2116",
  inkDim: "#5c5140",
  text: "#f3ecd8",
  dim: "#c9c2ae",
  blocked: "#e8820c",
  ask: "#4f7cc9",
  done: "#2f9e55",
  working: "#5fcf7a",
  bad: "#ef7a6a",
};

/** World's muted palette, one colour a room and its desks share. */
export const COLOURS = {
  red: "#a16e6a",
  orange: "#9a7555",
  yellow: "#877e50",
  green: "#658865",
  teal: "#4b8a87",
  blue: "#5f80a3",
  purple: "#83759f",
  pink: "#9a6e86",
};
export const CARPETS = [
  "#3d7c77",
  "#7a4f80",
  "#4e5e95",
  "#80693c",
  "#8b4e4e",
  "#4d7f56",
  "#6b5a8f",
  "#5c7a8c",
];
/** An office's roof, wall and floor. */
export const THEMES = [
  { roof: "#55669a", wall: "#ebe0ca", floor: "#b98a5b" },
  { roof: "#9a5a4c", wall: "#dde3e4", floor: "#a18766" },
  { roof: "#5b7a55", wall: "#e6dccb", floor: "#a98b6a" },
  { roof: "#7a5a92", wall: "#e9e2d4", floor: "#b4875f" },
  { roof: "#a07a3c", wall: "#e3e0d2", floor: "#9c8466" },
  { roof: "#3d7c88", wall: "#ece4cf", floor: "#b08a60" },
];

export const list = (value) => (Array.isArray(value) ? value : []);
export const text = (value) => (typeof value === "string" ? value.trim() : "");

/** FNV-1a: World's own hash, so names keep the colours World gives them. */
export function hash(value) {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Town's shading: towards black below zero, towards white above it. */
export function shade(hex, amount) {
  const n = Number.parseInt(hex.slice(1), 16);
  const part = (v) =>
    Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(part);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** "now", "12m", "3h", "2d": how long ago. */
export function span(ms) {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

/** 1204 as "1,204". */
export const many = (value) =>
  String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const plural = (count, one, more = `${one}s`) =>
  `${many(count)} ${count === 1 ? one : more}`;
