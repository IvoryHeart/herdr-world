// The person World's Town draws for an agent.
import { hash } from "./colours.js";

const SKINS = ["#f2c9a0", "#e3ad80", "#c68a5c", "#8d5a3b", "#f7d9bb"];
const HAIRS = [
  "#2b2026",
  "#5a3825",
  "#a0522d",
  "#e8c26a",
  "#c94f4f",
  "#3d4f8f",
  "#ece4da",
  "#1f3b2c",
];
const SHIRTS = [
  "#4f7cc9",
  "#d9644a",
  "#59a86b",
  "#9b6ad6",
  "#e0b33c",
  "#3fa7a3",
  "#d65c8e",
  "#6b7a8f",
];
const PANTS = ["#2e3447", "#4a3b2f", "#30404a", "#3b3247"];

/**
 * Town's default look for an identity, or for the number World made of it: the
 * same person in both places.
 */
export function lookFor(identity) {
  const seed = typeof identity === "number" ? identity : hash(identity);
  let a = (seed * 7 + 1) | 0;
  const random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (values) => values[Math.floor(random() * values.length)];
  return {
    skin: pick(SKINS),
    hair: pick(HAIRS),
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    style: Math.floor(random() * 3),
  };
}

const STYLES = { short: 0, long: 1, cap: 2, bun: 3, shaved: 4 };
/** The look World published for this person, or Town's default for it. */
export const lookOf = (look, identity) =>
  look
    ? {
        skin: look.skin,
        hair: look.hair,
        shirt: look.shirt,
        pants: look.pants,
        style: STYLES[look.hair_style] ?? 0,
      }
    : lookFor(identity);
