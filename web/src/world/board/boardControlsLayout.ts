import { dockReserve } from "../bin/binDock";

export type BoardControl =
  | "work"
  | "lens"
  | "next"
  | "home"
  | "zoomOut"
  | "fit"
  | "zoomIn"
  | "tidy"
  | "menu";
export type BoardControlsLayout = {
  inline: BoardControl[];
  overflow: BoardControl[];
};

/** Measured widths, including margins; Work and the menu always retain their slots. */
export function boardControlsLayout({
  available,
  widths,
  count,
  phone,
  gap,
  chrome,
}: {
  available: number;
  widths: Readonly<Record<BoardControl, number>>;
  count: number;
  phone: boolean;
  gap: number;
  chrome: number;
}): BoardControlsLayout {
  let inline: BoardControl[] = [
    "work",
    "lens",
    "next",
    ...(count > 0 ? ["home" as const] : []),
    "zoomOut",
    "fit",
    "zoomIn",
    ...(!phone ? ["tidy" as const] : []),
    "menu",
  ];
  const occupied = () =>
    chrome +
    Math.max(0, inline.length - 1) * gap +
    inline.reduce((total, control) => total + widths[control], 0);
  // Lenses gives way first after the note chip: on a phone it is one tap
  // away in the menu, and its legend steps the lenses once one is on.
  for (const control of [
    "home",
    "lens",
    "fit",
    "zoomIn",
    "zoomOut",
    "tidy",
    "next",
  ] as const) {
    if (Math.ceil(occupied()) <= Math.floor(available)) break;
    inline = inline.filter((entry) => entry !== control);
  }
  return {
    inline,
    overflow: (
      ["home", "lens", "tidy", "fit", "zoomIn", "zoomOut", "next"] as const
    ).filter((control) => !inline.includes(control)),
  };
}

type Box = { left: number; right: number; top: number; bottom: number };

/**
 * Where Board's row stands among the controls floating over the page (the
 * bin's dock, the phone's Zen corner). `reserve` is the width taken from the
 * row's left edge to `gap` past the floats on its band, as for the dock
 * (bin/binDock.ts). When Work and the menu (`need`) no longer fit beside
 * them, the row rises `lift` pixels to stand `gap` above them instead of
 * sliding under them.
 */
export function boardControlsClearance(
  row: Box,
  floating: readonly Box[],
  need: number,
  gap: number,
): { reserve: number; lift: number } {
  let lift = 0;
  for (let round = 0; ; round++) {
    const band = { ...row, top: row.top - lift, bottom: row.bottom - lift };
    const takes = floating.map((float) => dockReserve(band, float, gap));
    const reserve = Math.max(0, ...takes);
    const blocking = floating.filter((_, index) => takes[index]! > 0);
    if (
      row.right - row.left - reserve >= need ||
      !blocking.length ||
      round > floating.length
    )
      return { reserve, lift };
    lift = row.bottom - Math.min(...blocking.map((float) => float.top)) + gap;
  }
}
