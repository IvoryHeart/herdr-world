import {
  THEME_KEY,
  ACCENT_COLOR_KEY,
  UI_SCALE_KEY,
  BLACK_BACKGROUND_KEY,
} from "./appAppearance";
import type { ITheme } from "@xterm/xterm";
import { TERMINAL_FONT_SCALE_KEY } from "./textScales";
import { worldLocalStorage } from "./browserStorage";
import { Suspense } from "react";
import {
  type AccentColor,
  normalizeAccentColor,
  normalizeTerminalFontFamily,
  normalizeTerminalFontScale,
  normalizeThemePreference,
  normalizeUiScale,
  normalizeBlackBackground,
  type ResolvedTheme,
  resolveSystemTheme,
  SYSTEM_THEME_QUERY,
  type ThemePreference,
} from "./appearance";
import { type ActiveDiffSelection } from "./components/DiffViewerPanel";
import { type ActiveFilePreviewSelection } from "./components/FilePreviewContent";
import { useSystemBack } from "./systemBack";
import { lazyWithReload } from "./lazyWithReload";
import {
  LEGACY_MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
  MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
  MOBILE_TERMINAL_SIDE_SHORTCUTS_STORAGE_KEY,
  type MobileTerminalShortcutRows,
  type MobileTerminalSideShortcuts,
  parseMobileTerminalShortcutRows,
  parseMobileTerminalSideShortcuts,
  serializeMobileTerminalShortcutRows,
} from "./mobileTerminalShortcuts";
import {
  CUSTOM_TERMINAL_THEMES_STORAGE_KEY,
  type CustomTerminalTheme,
  parseCustomTerminalThemes,
  parseTerminalThemeSelection,
  TERMINAL_THEME_SELECTION_STORAGE_KEY,
  type TerminalThemeSelection,
} from "./terminalThemes";
import { useStoreSelector } from "./store";
import { hideFloatShell, useFloatShellTarget } from "./world/floatShell";
import { type InspectorView } from "./workspaceResource";

export const MIN_SIDEBAR = 180;
export const MAX_SIDEBAR = 560;
const DEFAULT_SIDEBAR = 284;
export const TERMINAL_FONT_FAMILY_KEY = "terminalFontFamily";

// xterm.js is heavy; keep the overlay's own copy out of the initial bundle the
// same way LazyTerminalView does, since most sessions never open a popup.
const LazyPopupOverlay = lazyWithReload("popup-overlay", () =>
  import("./components/PopupOverlay").then((module) => ({
    default: module.PopupOverlay,
  })),
);

export function PopupOverlay({
  terminalTheme,
  terminalFontFamily,
  terminalFontScale,
}: {
  terminalTheme: ITheme;
  terminalFontFamily: string;
  terminalFontScale: number;
}) {
  // Gate the dynamic import on popup presence, not just its content, so a
  // session that never opens one never fetches xterm.js for it.
  const hasPopup = useStoreSelector((s) => s.popup !== null);
  if (!hasPopup) return null;
  return (
    <Suspense fallback={null}>
      <LazyPopupOverlay
        terminalTheme={terminalTheme}
        terminalFontFamily={terminalFontFamily}
        terminalFontScale={terminalFontScale}
      />
    </Suspense>
  );
}

// In PopupOverlay's chunk; TerminalView's chunk brings xterm's styles.
const LazyFloatShellOverlay = lazyWithReload("float-shell-overlay", () =>
  Promise.all([
    import("./components/TerminalView"),
    import("./components/PopupOverlay"),
  ]).then(([, module]) => ({ default: module.FloatShellOverlay })),
);

/** World's float shell on herdr-core; xterm loads only once one opens. */
export function FloatShellOverlay(props: {
  terminalTheme: ITheme;
  terminalFontFamily: string;
  terminalFontScale: number;
}) {
  const open = useFloatShellTarget() !== null;
  // The phone's Back hides it first, as it closes other popups.
  useSystemBack(open, hideFloatShell, "popup");
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <LazyFloatShellOverlay {...props} />
    </Suspense>
  );
}

export type Theme = ThemePreference;
export type MobileView =
  | "workspaces"
  | "session"
  | "annotations"
  | "assistant"
  | InspectorView;

export function normalizeSidebarWidth(value: number): number {
  return Number.isFinite(value) && value >= MIN_SIDEBAR && value <= MAX_SIDEBAR
    ? value
    : DEFAULT_SIDEBAR;
}

export function loadSidebarWidth(): number {
  return normalizeSidebarWidth(
    Number(worldLocalStorage.getItem("sidebarWidth")),
  );
}

export function loadTheme(): Theme {
  return normalizeThemePreference(worldLocalStorage.getItem(THEME_KEY));
}

export function loadSystemTheme(): ResolvedTheme {
  return resolveSystemTheme(window.matchMedia(SYSTEM_THEME_QUERY));
}

export function loadAccentColor(): AccentColor {
  return normalizeAccentColor(worldLocalStorage.getItem(ACCENT_COLOR_KEY));
}

export function loadUiScale(): number {
  return normalizeUiScale(worldLocalStorage.getItem(UI_SCALE_KEY));
}

export function loadTerminalFontScale(): number {
  return normalizeTerminalFontScale(
    worldLocalStorage.getItem(TERMINAL_FONT_SCALE_KEY),
    worldLocalStorage.getItem(UI_SCALE_KEY),
  );
}

export function loadTerminalFontFamily(): string {
  return normalizeTerminalFontFamily(
    worldLocalStorage.getItem(TERMINAL_FONT_FAMILY_KEY),
  );
}

export function loadBlackBackground(): boolean {
  return normalizeBlackBackground(
    worldLocalStorage.getItem(BLACK_BACKGROUND_KEY),
  );
}

export function loadTerminalThemeSelection(): TerminalThemeSelection {
  return parseTerminalThemeSelection(
    worldLocalStorage.getItem(TERMINAL_THEME_SELECTION_STORAGE_KEY),
  );
}

export function loadCustomTerminalThemes(): CustomTerminalTheme[] {
  return parseCustomTerminalThemes(
    worldLocalStorage.getItem(CUSTOM_TERMINAL_THEMES_STORAGE_KEY),
  );
}

export function loadMobileTerminalShortcuts(): MobileTerminalShortcutRows {
  const current = worldLocalStorage.getItem(
    MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
  );
  if (current !== null) return parseMobileTerminalShortcutRows(current);
  const legacy = worldLocalStorage.getItem(
    LEGACY_MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
  );
  const migrated = parseMobileTerminalShortcutRows(legacy);
  if (legacy !== null) {
    worldLocalStorage.setItem(
      MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
      serializeMobileTerminalShortcutRows(migrated),
    );
  }
  return migrated;
}

export function loadMobileTerminalSideShortcuts(): MobileTerminalSideShortcuts {
  return parseMobileTerminalSideShortcuts(
    worldLocalStorage.getItem(MOBILE_TERMINAL_SIDE_SHORTCUTS_STORAGE_KEY),
  );
}

export function emptyActiveDiffSelection(): ActiveDiffSelection {
  return {
    entry: null,
    file: null,
    loading: false,
    error: null,
    entries: [],
    files: {},
    fileErrors: {},
    summaryLoading: false,
  };
}

export function emptyActiveFilePreviewSelection(): ActiveFilePreviewSelection {
  return {
    entry: null,
    preview: null,
    loading: false,
    error: null,
  };
}
