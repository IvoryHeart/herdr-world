import type { ReactNode } from "react";
import { fitToArea, useHoverPlacement } from "../hoverPlacement";
import "./townReceptionMarquee.css";
import type { TownPortrait } from "./townAppearance";
import { TownPortraitImage } from "./TownPortraitImage";

/** Faces a closed reception shows; the rest are a count. */
export const TOWN_MARQUEE_FACES = 5;

/** One visitor as the marquee draws it. */
export type TownMarqueeFace = {
  key: string;
  done: boolean;
  /** Its portrait (townAppearance.ts townPortrait). */
  portrait: TownPortrait;
};

/**
 * A closed reception (#903): a small marquee over the door with the host's
 * name, how many need you and the first few faces waiting. It is a picture of
 * the board, not a second set of controls: the board itself opens over it on
 * hover, keyboard focus or a tap on the lobby, and holds every control.
 */
export function TownReceptionMarquee({
  label,
  waiting,
  faces,
}: {
  label: string;
  waiting: number;
  faces: readonly TownMarqueeFace[];
}) {
  const shown = faces.slice(0, TOWN_MARQUEE_FACES);
  return (
    <div className="town-reception-marquee" aria-hidden="true">
      <span className="town-reception-marquee-name">{label}</span>
      {waiting ? <b>{waiting}</b> : null}
      {shown.map((face) => (
        <span
          key={face.key}
          className="town-reception-face"
          data-done={face.done || undefined}
        >
          <TownPortraitImage portrait={face.portrait} width={28} height={40} />
        </span>
      ))}
      {faces.length > shown.length ? (
        <span className="town-reception-marquee-more">
          +{faces.length - shown.length}
        </span>
      ) : null}
    </div>
  );
}

/**
 * A reception's full board, standing on the marquee's foot. It opens over
 * the marquee on hover, focus or a lobby tap (`open`), and by the shared
 * rule (hoverPlacement.ts, #2005) a reception near the top of the screen, or
 * under a window, has it below the marquee or beside it instead, shifted
 * along that edge to stay clear of the top bar and the screen's edges. A
 * board with more than the visible area holds (a phone, a zoomed-in camera)
 * is capped to it and scrolls, so every row stays reachable.
 */
export function TownReceptionBoard({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const placed = useHoverPlacement<HTMLDivElement>({
    shown: open,
    hover: true,
    fit: fitToArea,
    // The marquee's foot: the board rises from it, or hangs below it.
    anchor: (board) => {
      const marquee = board.parentElement?.getBoundingClientRect();
      return marquee
        ? {
            left: marquee.left,
            right: marquee.right,
            top: marquee.bottom,
            bottom: marquee.bottom,
          }
        : null;
    },
  });
  return (
    <div className="town-reception-board" ref={placed.ref}>
      {children}
    </div>
  );
}
