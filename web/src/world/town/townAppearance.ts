import { useEffect, useSyncExternalStore } from "react";
import { terminalKey } from "../../../../shared/relations";
import type { TerminalAppearance } from "../../../../shared/worldAppearance";
import { townLookOf } from "../agentProfiles";
import type { OfficeAgent } from "../herdrOfficeProjection";
import { worldRuntimeStore } from "../runtimeStore";
import { townLookFor, type TownLook } from "./townSprites";

type PublishedLooks = () => Readonly<Record<string, TerminalAppearance>>;

const NO_LOOKS: Readonly<Record<string, TerminalAppearance>> = Object.freeze(
  {},
);
const publishedLooks: PublishedLooks = () =>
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
