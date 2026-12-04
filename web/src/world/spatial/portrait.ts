import type { OfficeAgent } from "../herdrOfficeProjection";
import type { OfficePaneDevice } from "../officeProjectionTypes";
import { townPortraitIsCloseup, townPortraitOf } from "../town/townCloseup";
import {
  createTownLookResolver,
  publishedLooks,
  townTerminalLook,
  usePublishedLooks,
  type TownLook,
} from "./look";

/**
 * Town's portraits of agents and terminals, drawn from the look
 * spatial/look.ts resolves.
 */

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
