export type TownCanvasCase = [
  width: number,
  height: number,
  scale: string,
  flightFrameDelay: number,
];

// Synthetic viewports partitioned into independent journeys, retaining
// every interaction and the reception filter cases (#501).
export const townCanvasCases = {
  // Each independent acceptance boundary owns a file and its original viewport.
  baseline: [
    [390, 844, "recovery", 0],
    [1440, 900, "recovery", 0],
  ],
  // Town's GPU context lost, restored or never restored (#1815).
  context: [
    [390, 844, "context", 0],
    [1440, 900, "context", 0],
  ],
  bus: [
    [1440, 900, "bus", 0],
    [390, 900, "bus", 0],
  ],
  reception: [
    [390, 844, "reception", 0],
    [1440, 900, "reception", 0],
  ],
  "desktop-summary": [[1440, 900, "typical-summary", 0]],
  "desktop-peeks": [[1440, 900, "typical-peeks", 0]],
  "desktop-activation": [[1440, 900, "typical-activation", 0]],
  "desktop-lighting": [[1440, 900, "typical-lighting", 0]],
  "desktop-moves": [[1440, 900, "typical-moves", 0]],
  "desktop-reflow": [[1440, 900, "typical-reflow", 0]],
  "phone-summary": [[390, 900, "typical-summary", 0]],
  "phone-peeks": [[390, 900, "typical-peeks", 0]],
  "phone-activation": [[390, 900, "typical-activation", 0]],
  "phone-lighting": [[390, 900, "typical-lighting", 0]],
  "phone-moves": [[390, 900, "typical-moves", 0]],
  "phone-reflow": [[390, 900, "typical-reflow", 0]],
  "max-summary": [[1440, 900, "max-summary", 0]],
  "max-peeks": [[1440, 900, "max-peeks", 0]],
  "max-activation": [[1440, 900, "max-activation", 0]],
  "max-lighting": [[1440, 900, "max-lighting", 0]],
  "max-moves": [[1440, 900, "max-moves", 0]],
  "max-reflow": [[1440, 900, "max-reflow", 0]],
  extended: (
    [
      [390, 844],
      [960, 1080],
      [1440, 900],
    ] as const
  ).flatMap(([width, height]) =>
    ["controls", "moves", "reflow"].map(
      (phase): TownCanvasCase => [width, height, `extended-${phase}`, 0],
    ),
  ),
  portrait: [
    [1080, 1920, "extended-controls", 0],
    [1080, 1920, "extended-moves", 0],
    [1080, 1920, "extended-reflow", 0],
    // The same town/viewport, focused on real camera flights under slow frames.
    [1080, 1920, "extended", 300],
  ],
  fold: [
    [390, 844, "fold", 0],
    [960, 1080, "fold", 0],
    [1440, 900, "fold", 0],
    [1080, 1920, "fold", 0],
    [2560, 1440, "fold", 0],
    [390, 844, "fold-protected", 0],
  ],
  navigation: [
    [390, 844, "incremental", 0],
    [1440, 900, "plates", 0],
    [390, 844, "plates", 0],
    [390, 844, "protected", 0],
    [390, 844, "navigation", 0],
    [1440, 900, "navigation", 0],
    [412, 915, "core", 0],
    [1440, 900, "core", 0],
    // Each building opens its window, one frame for all (#1170).
    [1440, 900, "places", 0],
    [390, 844, "places", 0],
  ],
  // A place that opens in place, on the synthetic test place (#1589).
  "in-place": [
    [1440, 900, "in-place", 0],
    [390, 844, "in-place", 0],
    [1440, 900, "in-place-reduced", 0],
  ],
} satisfies Record<string, TownCanvasCase[]>;

/** Split only the long interaction journeys; other scale names stay intact. */
export function townCanvasPhase(token: string) {
  const split = /^(extended|typical|max)-(.+)$/.exec(token);
  const scale = split?.[1] ?? token;
  const phase = split?.[2] ?? "all";
  if (
    ![
      "all",
      "controls",
      "summary",
      "peeks",
      "activation",
      "lighting",
      "moves",
      "reflow",
    ].includes(phase)
  )
    throw new Error("Unknown Town case phase");
  return { scale, phase };
}
