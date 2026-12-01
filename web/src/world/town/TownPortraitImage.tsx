import type { TownPortrait } from "./townAppearance";

/**
 * An agent's portrait (townAppearance.ts townPortrait): its close-up shown
 * smoothed, or today's character pixelated (as its box's CSS draws it) where
 * the screen is too coarse for the close-up.
 */
export function TownPortraitImage({
  portrait,
  width,
  height,
}: {
  portrait: TownPortrait;
  width?: number;
  height?: number;
}) {
  return (
    <img
      className="town-portrait"
      data-closeup={portrait.closeup || undefined}
      style={portrait.closeup ? { imageRendering: "auto" } : undefined}
      src={portrait.src}
      alt=""
      width={width}
      height={height}
    />
  );
}
