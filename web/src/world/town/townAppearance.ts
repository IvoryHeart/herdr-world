import type { OfficeAgent } from "../herdrOfficeProjection";
import type { OfficePaneDevice } from "../officeProjectionTypes";
import { townPortraitIsCloseup, townPortraitOf } from "./townCloseup";
import {
  createTownLookResolver,
  publishedLooks,
  townTerminalLook,
  usePublishedLooks,
  type TownLook,
} from "../spatial/look";

/**
 * Kept at this path while the open Town place PRs (#1600, #1601, #1609,
 * #1628) import it; each moves its imports when it lands, and this goes.
 * @internal
 */
export { createTownLookResolver, usePublishedLooks } from "../spatial/look";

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
