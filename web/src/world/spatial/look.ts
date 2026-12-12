/**
 * Look resolution for every view that draws agents as characters (Town, the
 * World view, portraits): each agent's look is the one World published for
 * its terminal (shared/worldAppearance.ts: its avatar's, else its profile's),
 * else World's default for its key. Each view draws the look in its own art;
 * the tab colour never recolours the body.
 */

import { useEffect, useSyncExternalStore } from "react";
import { terminalKey } from "../../../../shared/relations";
import type { TerminalAppearance } from "../../../../shared/worldAppearance";
import { townLookOf } from "../agentProfiles";
import type { OfficeAgent } from "../herdrOfficeProjection";
import { worldRuntimeStore } from "../runtimeStore";

export function townHash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function townRandom(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

export type TownOutfit = "shirt" | "hoodie" | "coat" | "dress" | "captain";

export type TownAccessory =
  | "none"
  | "glasses"
  | "headset"
  | "scarf"
  | "badge"
  | "pencil";

/**
 * A character's appearance. `style` is the hair: 0 short, 1 long, 2 cap,
 * 3 bun, 4 shaved. An agent without a profile gets a look derived from its
 * identity (shirt, no accessory); a profile pins every field.
 */
export type TownLook = {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  style: 0 | 1 | 2 | 3 | 4;
  outfit?: TownOutfit;
  accessory?: TownAccessory;
};

/** Deterministic appearance for an identity. */
export function townLookFor(identity: string): TownLook {
  const random = townRandom(townHash(identity) * 7 + 1);
  const pick = <T>(values: readonly T[]) =>
    values[Math.floor(random() * values.length)]!;
  return {
    skin: pick(SKINS),
    hair: pick(HAIRS),
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    style: Math.floor(random() * 3) as 0 | 1 | 2,
  };
}

type PublishedLooks = () => Readonly<Record<string, TerminalAppearance>>;

const NO_LOOKS: Readonly<Record<string, TerminalAppearance>> = Object.freeze(
  {},
);

export const publishedLooks: PublishedLooks = () =>
  worldRuntimeStore.get().appearance?.terminals ?? NO_LOOKS;

/**
 * Each agent's Town look: the look World published for its terminal
 * (shared/worldAppearance.ts: its avatar's, else its profile's), drawn as a
 * Town sprite, else World's default for its key. Frame reads stay
 * allocation-free; retired immutable agent objects can be collected.
 */
export function createTownLookResolver(
  readLooks: PublishedLooks = publishedLooks,
) {
  const cache = new WeakMap<
    OfficeAgent,
    { entry: TerminalAppearance | undefined; key: string; look: TownLook }
  >();
  return (agent: OfficeAgent | undefined, key: string): TownLook => {
    if (!agent) return townLookFor(key);
    const terminal = agent.currentTerminalRef;
    const entry =
      readLooks()[
        terminalKey({
          connection_id: terminal.connectionId,
          terminal_id: terminal.nativeId,
        })
      ];
    const previous = cache.get(agent);
    if (previous && previous.entry === entry) return previous.look;
    const input = entry?.look ?? null;
    const inputKey = input ? JSON.stringify(input) : key;
    const look =
      previous?.key === inputKey
        ? previous.look
        : input
          ? townLookOf(input)
          : townLookFor(key);
    cache.set(agent, { entry, key: inputKey, look });
    return look;
  };
}

/**
 * The look World published for one terminal as a Town look, else World's
 * default for `key`: for views that hold a terminal rather than Town's agent
 * (the Inspector, a terminal's question at reception).
 */
export function townTerminalLook(
  terminals: Readonly<Record<string, TerminalAppearance>> | null | undefined,
  connectionId: string,
  terminalId: string | null | undefined,
  key: string,
): TownLook {
  const entry = terminalId
    ? terminals?.[
        terminalKey({ connection_id: connectionId, terminal_id: terminalId })
      ]
    : undefined;
  return entry?.look ? townLookOf(entry.look) : townLookFor(key);
}

/** The looks World published; a new object only when one changes. */
export const usePublishedLooks = () =>
  useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedLooks,
    publishedLooks,
  );

/**
 * Draw again when World publishes new looks: frames read them, but a
 * settled Town draws only on request.
 */
export function useRedrawOnPublishedLooks(redraw: () => void) {
  const looks = usePublishedLooks();
  // Only a new publication's looks ask for a frame.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => redraw(), [looks]);
}
