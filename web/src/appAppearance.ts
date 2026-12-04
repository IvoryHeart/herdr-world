import { worldLocalStorage } from "./browserStorage";
import { measuredFixedPositionScale } from "./fixedPositionScale";
import {
  UI_SCALE_DEFAULT,
  serializeBlackBackground,
  type AccentColor,
  type ResolvedTheme,
  type ThemePreference,
} from "./appearance";

export const THEME_KEY = "theme";
export const ACCENT_COLOR_KEY = "accentColor";
export const UI_SCALE_KEY = "uiScale";
export const BLACK_BACKGROUND_KEY = "blackBackground";

/** Apply shared shell appearance before paint, measuring only non-default zoom. */
export function applyAppAppearance({
  theme,
  accentColor,
  resolvedTheme,
  blackBackground,
  uiScale,
}: {
  theme: ThemePreference;
  accentColor: AccentColor;
  resolvedTheme: ResolvedTheme;
  blackBackground: boolean;
  uiScale: number;
}) {
  document.documentElement.dataset.theme = resolvedTheme;
  document.documentElement.style.colorScheme = resolvedTheme;
  worldLocalStorage.setItem(THEME_KEY, theme);
  document.documentElement.dataset.accent = accentColor;
  worldLocalStorage.setItem(ACCENT_COLOR_KEY, accentColor);
  if (blackBackground) document.documentElement.dataset.black = "";
  else delete document.documentElement.dataset.black;
  document.documentElement.style.zoom =
    uiScale === UI_SCALE_DEFAULT ? "" : String(uiScale / 100);
  if (uiScale === UI_SCALE_DEFAULT) {
    document.documentElement.style.removeProperty("--ui-scale");
    document.documentElement.style.removeProperty("--config-sheet-max-height");
  } else {
    const scale = uiScale / 100;
    document.documentElement.style.setProperty("--ui-scale", String(scale));
    document.documentElement.style.setProperty(
      "--config-sheet-max-height",
      `min(calc(78dvh / ${scale}), calc(640px / ${scale}))`,
    );
  }
  // Radix positions popovers using getBoundingClientRect. Some engines
  // return pre-zoom layout px instead of visual viewport px under CSS
  // zoom, which breaks the static 1/zoom portal compensation. Measure the
  // actual ratio and compensate with it so anchoring works either way.
  const zoomRectRatio =
    uiScale === UI_SCALE_DEFAULT ? 1 : measuredFixedPositionScale();
  document.documentElement.style.setProperty(
    "--popover-portal-zoom",
    String(1 / zoomRectRatio),
  );
  document.documentElement.style.setProperty(
    "--popover-content-zoom",
    String(zoomRectRatio),
  );
  worldLocalStorage.setItem(UI_SCALE_KEY, String(uiScale));
  worldLocalStorage.setItem(
    BLACK_BACKGROUND_KEY,
    serializeBlackBackground(blackBackground),
  );
}
