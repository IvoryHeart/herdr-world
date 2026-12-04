import { useEffect, useSyncExternalStore } from "react";
import { terminalKey } from "../../../../shared/relations";
import type { TerminalAppearance } from "../../../../shared/worldAppearance";
import { townLookOf } from "../agentProfiles";
import type { OfficeAgent } from "../herdrOfficeProjection";
import type { OfficePaneDevice } from "../officeProjectionTypes";
import { worldRuntimeStore } from "../runtimeStore";
import { townPortraitIsCloseup, townPortraitOf } from "./townCloseup";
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

/**
 * The look World published for one terminal as a Town look, else World's
 * default for `key`: for views that hold a terminal rather than Town's agent
 * (the Inspector, a terminal's question at reception).
 */
function townTerminalLook(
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

/** A portrait image, and whether it is the close-up (shown smoothed) or today's character (shown pixelated). */
export type TownPortrait = { src: string; closeup: boolean };

/** `look`'s portrait for `scale` CSS pixels per pixel of today's character. */
function portraitAt(look: TownLook, scale: number): TownPortrait {
  const closeup = townPortraitIsCloseup(scale);
  return { src: townPortraitOf(look, closeup), closeup };
}

/**
 * A terminal's Town look as World published it now (the Library's readers):
 * read under usePublishedLooks, so a new look draws again.
 */
export function townTerminalLookNow(
  connectionId: string,
  terminalId: string | null | undefined,
  key: string,
): TownLook {
  return townTerminalLook(publishedLooks(), connectionId, terminalId, key);
}

const portraitLooks = createTownLookResolver();
/**
 * An agent's (or a terminal's) portrait, from the look World published for
 * it: the same character Town draws at its desk, up close (townCloseup.ts)
 * where the screen shows every art pixel at `scale` CSS pixels per pixel of
 * today's character, else today's character. Components read it under
 * useTownPortraits, so a new look draws again.
 */
function townPortrait(who: OfficeAgent | OfficePaneDevice, scale: number) {
  return portraitAt(
    "terminalRef" in who
      ? townTerminalLook(
          publishedLooks(),
          who.terminalRef.connectionId,
          who.terminalRef.nativeId,
          who.key,
        )
      : portraitLooks(who, who.key),
    scale,
  );
}

/**
 * A terminal's portrait for the Inspector's header (32 × 44: 2.2 CSS pixels
 * per character pixel), from the look World published for it; the header
 * draws again on each publication. `nodeId` keys World's default look.
 * `portraitSmooth`: the close-up, shown smoothed.
 */
export function townInspectorPortrait(at: {
  connectionId: string;
  terminalId?: string | null;
  nodeId: string;
}) {
  const { src, closeup } = portraitAt(
    townTerminalLook(
      publishedLooks(),
      at.connectionId,
      at.terminalId,
      at.nodeId,
    ),
    2.2,
  );
  return { portrait: src, portraitSmooth: closeup };
}

/** townPortrait, drawn again when World publishes new looks. */
export function useTownPortraits() {
  usePublishedLooks();
  return townPortrait;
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
