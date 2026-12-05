import { clock } from "./clock";
import {
  MIN_SIDEBAR,
  MAX_SIDEBAR,
  TERMINAL_FONT_FAMILY_KEY,
  normalizeSidebarWidth,
  loadSidebarWidth,
  loadTheme,
  loadAccentColor,
  loadUiScale,
  loadTerminalFontScale,
  loadTerminalFontFamily,
  loadBlackBackground,
  loadTerminalThemeSelection,
  loadCustomTerminalThemes,
  loadMobileTerminalShortcuts,
  loadMobileTerminalSideShortcuts,
  emptyActiveDiffSelection,
} from "./appSettings";
import {
  applyAppAppearance,
  THEME_KEY,
  ACCENT_COLOR_KEY,
  UI_SCALE_KEY,
  BLACK_BACKGROUND_KEY,
} from "./appAppearance";
import { preferencesStorageKey } from "./workspaceResource";
import {
  MOBILE_CONTROLS_PLACEMENT_STORAGE_KEY,
  readMobileControlsPlacement,
} from "./mobileControlsPlacement";
import { TERMINAL_FONT_SCALE_KEY, useTextScales } from "./textScales";
import { subscribeLocalStorage, worldLocalStorage } from "./browserStorage";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  loadZenMode,
  resolveSystemTheme,
  SYSTEM_THEME_QUERY,
} from "./appearance";
import { paneHasAgentHistory } from "./components/agentSession";
import {
  LEGACY_MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
  MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
  MOBILE_TERMINAL_SIDE_SHORTCUTS_STORAGE_KEY,
  serializeMobileTerminalShortcutRows,
  serializeMobileTerminalSideShortcuts,
} from "./mobileTerminalShortcuts";
import {
  CUSTOM_TERMINAL_THEMES_STORAGE_KEY,
  serializeCustomTerminalThemes,
  serializeTerminalThemeSelection,
  TERMINAL_THEME_SELECTION_STORAGE_KEY,
} from "./terminalThemes";
import { noticeAutoDismissDelay, store } from "./store";
import {
  INSPECTOR_MIN_BOTTOM,
  INSPECTOR_MIN_RIGHT,
  type InspectorDock,
  type InspectorView,
  inspectorMaximumSize,
  normalizeInspectorViews,
  readInspectorPreferences,
  writeInspectorPreferences,
} from "./workspaceResource";
import type { useAppKeyboardShortcuts } from "./appKeyboardShortcuts";

export type AppLayoutControlsScope = ReturnType<typeof useAppKeyboardShortcuts>;

export function useAppLayoutControls(ctx: AppLayoutControlsScope) {
  const {
    onInspectorViewChange,
    operations,
    s,
    mobile,
    sidebarWidth,
    setSidebarWidth,
    setMobileView,
    setAssistantFloating,
    theme,
    setTheme,
    setSystemTheme,
    resolvedTheme,
    blackBackground,
    setBlackBackground,
    accentColor,
    setAccentColor,
    uiScale,
    setUiScale,
    terminalFontScale,
    setTerminalFontScale,
    setTerminalFontName,
    mobileTerminalShortcuts,
    setMobileTerminalShortcuts,
    mobileTerminalSideShortcuts,
    setMobileTerminalSideShortcuts,
    terminalThemeSelection,
    setTerminalThemeSelection,
    customTerminalThemes,
    setCustomTerminalThemes,
    zenKey,
    zenKeyRef,
    zenDefaultRef,
    setMobileControlsPlacement,
    inspectorStateRef,
    setAnnotationsFloating,
    annotationsDocked,
    inspectorFocusRequestRef,
    inspectorStageRef,
    inspectorResizeFrameRef,
    setActiveDiff,
    inspectorHistoryPane,
    commitInspectorState,
    updateInspectorState,
    applyZenMode,
  } = ctx;
  useEffect(() => {
    const media = window.matchMedia(SYSTEM_THEME_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setSystemTheme(resolveSystemTheme(event));
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  useLayoutEffect(() => {
    applyAppAppearance({
      theme,
      accentColor,
      resolvedTheme,
      blackBackground,
      uiScale,
    });
  }, [accentColor, blackBackground, resolvedTheme, theme, uiScale]);
  useTextScales(terminalFontScale);
  // A view switch moves to that view's own Zen choice, or its default.
  const applyZenModeRef = useRef(applyZenMode);
  applyZenModeRef.current = applyZenMode;
  useEffect(() => {
    applyZenModeRef.current(loadZenMode(zenKey, zenDefaultRef.current));
  }, [zenKey]);
  useEffect(() => {
    worldLocalStorage.setItem(
      MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY,
      serializeMobileTerminalShortcutRows(mobileTerminalShortcuts),
    );
  }, [mobileTerminalShortcuts]);
  useEffect(() => {
    worldLocalStorage.setItem(
      MOBILE_TERMINAL_SIDE_SHORTCUTS_STORAGE_KEY,
      serializeMobileTerminalSideShortcuts(mobileTerminalSideShortcuts),
    );
  }, [mobileTerminalSideShortcuts]);
  useEffect(() => {
    worldLocalStorage.setItem(
      TERMINAL_THEME_SELECTION_STORAGE_KEY,
      serializeTerminalThemeSelection(terminalThemeSelection),
    );
  }, [terminalThemeSelection]);
  useEffect(() => {
    worldLocalStorage.setItem(
      CUSTOM_TERMINAL_THEMES_STORAGE_KEY,
      serializeCustomTerminalThemes(customTerminalThemes),
    );
  }, [customTerminalThemes]);
  useEffect(
    () =>
      subscribeLocalStorage((key) => {
        if (key === null || key === THEME_KEY) setTheme(loadTheme());
        if (key === null || key === BLACK_BACKGROUND_KEY)
          setBlackBackground(loadBlackBackground());
        if (key === null || key === ACCENT_COLOR_KEY)
          setAccentColor(loadAccentColor());
        if (key === null || key === UI_SCALE_KEY) setUiScale(loadUiScale());
        if (
          key === null ||
          key === TERMINAL_FONT_SCALE_KEY ||
          key === UI_SCALE_KEY
        )
          setTerminalFontScale(loadTerminalFontScale());
        if (key === null || key === TERMINAL_FONT_FAMILY_KEY)
          setTerminalFontName(loadTerminalFontFamily());
        if (key === null || key === zenKeyRef.current)
          applyZenMode(loadZenMode(zenKeyRef.current, zenDefaultRef.current));
        if (key === null || key === "sidebarWidth")
          setSidebarWidth(loadSidebarWidth());
        if (key === null || key === "annotationPanelMode")
          setAnnotationsFloating(
            worldLocalStorage.getItem("annotationPanelMode") !== "fixed",
          );
        if (key === null || key === "assistantPanelMode")
          setAssistantFloating(
            worldLocalStorage.getItem("assistantPanelMode") !== "fixed",
          );
        if (key === null || key === MOBILE_CONTROLS_PLACEMENT_STORAGE_KEY)
          setMobileControlsPlacement(readMobileControlsPlacement());
        if (
          key === null ||
          key === MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY ||
          key === LEGACY_MOBILE_TERMINAL_SHORTCUTS_STORAGE_KEY
        )
          setMobileTerminalShortcuts(loadMobileTerminalShortcuts());
        if (key === null || key === MOBILE_TERMINAL_SIDE_SHORTCUTS_STORAGE_KEY)
          setMobileTerminalSideShortcuts(loadMobileTerminalSideShortcuts());
        if (key === null || key === TERMINAL_THEME_SELECTION_STORAGE_KEY)
          setTerminalThemeSelection(loadTerminalThemeSelection());
        if (key === null || key === CUSTOM_TERMINAL_THEMES_STORAGE_KEY)
          setCustomTerminalThemes(loadCustomTerminalThemes());
      }),
    [applyZenMode],
  );
  useEffect(
    () =>
      subscribeLocalStorage((key) => {
        const current = inspectorStateRef.current;
        if (
          !current ||
          (key !== null && key !== preferencesStorageKey(current.scope))
        )
          return;
        const preferences = readInspectorPreferences(
          worldLocalStorage,
          current.scope,
        );
        const dock = preferences.dock;
        const preferredSize =
          dock === "right" ? preferences.rightSize : preferences.bottomSize;
        const stage = inspectorStageRef.current;
        const size =
          stage &&
          ((dock === "right" && stage.clientWidth >= 1000) ||
            (dock === "bottom" && stage.clientHeight > 0))
            ? Math.min(
                preferredSize,
                inspectorMaximumSize(
                  dock,
                  stage.clientWidth,
                  stage.clientHeight,
                  annotationsDocked,
                ),
              )
            : preferredSize;
        if (
          current.dock === dock &&
          current.size === size &&
          current.expanded === preferences.expanded
        )
          return;
        // Layout is shared; opening, view, file and focus stay in this tab.
        const next = {
          ...current,
          dock,
          size,
          expanded: preferences.expanded,
        };
        if (inspectorFocusRequestRef.current?.state === current)
          inspectorFocusRequestRef.current.state = next;
        commitInspectorState(next);
      }),
    [annotationsDocked, commitInspectorState],
  );
  const notice = s.notice;
  useEffect(() => {
    if (!notice) return;
    const dismissDelay = noticeAutoDismissDelay(notice);
    if (dismissDelay === null) return;
    const noticeId = notice.id;
    const timer = clock.setTimeout(() => {
      if (operations.get().notice?.id === noticeId) store.clearNotice();
    }, dismissDelay);
    return () => clock.clearTimeout(timer);
  }, [operations, notice]);
  useEffect(() => {
    const normalizedWidth = normalizeSidebarWidth(sidebarWidth);
    if (normalizedWidth !== sidebarWidth) {
      setSidebarWidth(normalizedWidth);
      return;
    }
    worldLocalStorage.setItem("sidebarWidth", String(normalizedWidth));
  }, [sidebarWidth]);

  const setInspectorView = (view: InspectorView) => {
    const current = inspectorStateRef.current;
    if (!current) return;
    if (
      current.availableViews &&
      !normalizeInspectorViews(current.availableViews).includes(view)
    ) {
      return;
    }
    if (view === "history" && !paneHasAgentHistory(inspectorHistoryPane)) {
      return;
    }
    const next = {
      ...current,
      open: true,
      view,
      originPaneId:
        view === "history"
          ? inspectorHistoryPane?.pane_id
          : current.originPaneId,
    };
    commitInspectorState(next);
    writeInspectorPreferences(worldLocalStorage, next);
    onInspectorViewChange?.(view);
    if (mobile) setMobileView(view);
  };
  const setInspectorDock = (dock: InspectorDock) => {
    const current = inspectorStateRef.current;
    if (!current || current.dock === dock) return;
    const preferences = readInspectorPreferences(
      worldLocalStorage,
      current.scope,
    );
    const next = {
      ...current,
      dock,
      size: dock === "right" ? preferences.rightSize : preferences.bottomSize,
      expanded: false,
    };
    commitInspectorState(next);
    writeInspectorPreferences(worldLocalStorage, next);
  };
  const clearInspectorDetail = () => {
    const current = inspectorStateRef.current;
    if (current?.view !== "files") {
      setActiveDiff(emptyActiveDiffSelection());
    }
  };
  const resizeInspectorWithKeyboard = (e: React.KeyboardEvent) => {
    const current = inspectorStateRef.current;
    const stage = inspectorStageRef.current;
    if (!current || !stage || current.expanded) return;
    const increase =
      current.dock === "right" ? e.key === "ArrowLeft" : e.key === "ArrowUp";
    const decrease =
      current.dock === "right" ? e.key === "ArrowRight" : e.key === "ArrowDown";
    if (!increase && !decrease) return;
    e.preventDefault();
    const bounds = stage.getBoundingClientRect();
    const minimum =
      (current.dock === "right" ? INSPECTOR_MIN_RIGHT : INSPECTOR_MIN_BOTTOM) /
      (annotationsDocked ? 2 : 1);
    const maximum = inspectorMaximumSize(
      current.dock,
      bounds.width,
      bounds.height,
      annotationsDocked,
    );
    const next = {
      ...current,
      size: Math.min(
        maximum,
        Math.max(
          minimum,
          Math.min(current.size, maximum) + (increase ? 24 : -24),
        ),
      ),
    };
    commitInspectorState(next);
    writeInspectorPreferences(worldLocalStorage, next);
  };
  const startInspectorResize = (e: React.PointerEvent) => {
    const current = inspectorStateRef.current;
    const stage = inspectorStageRef.current;
    if (!current || !stage || current.expanded) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const dock = current.dock;
    const bounds = stage.getBoundingClientRect();
    const maxSize = inspectorMaximumSize(
      dock,
      bounds.width,
      bounds.height,
      annotationsDocked,
    );
    const startSize = Math.min(current.size, maxSize);
    let finalSize = startSize;
    const onMove = (event: PointerEvent) => {
      finalSize = Math.min(
        maxSize,
        Math.max(
          (dock === "right" ? INSPECTOR_MIN_RIGHT : INSPECTOR_MIN_BOTTOM) /
            (annotationsDocked ? 2 : 1),
          startSize +
            (dock === "right"
              ? startX - event.clientX
              : startY - event.clientY),
        ),
      );
      if (inspectorResizeFrameRef.current !== null) return;
      inspectorResizeFrameRef.current = clock.requestAnimationFrame(() => {
        inspectorResizeFrameRef.current = null;
        updateInspectorState((value) =>
          value ? { ...value, size: finalSize } : value,
        );
      });
    };
    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (inspectorResizeFrameRef.current !== null) {
        clock.cancelAnimationFrame(inspectorResizeFrameRef.current);
        inspectorResizeFrameRef.current = null;
      }
      const latest = inspectorStateRef.current;
      if (!latest) return;
      const next = { ...latest, size: finalSize };
      commitInspectorState(next);
      writeInspectorPreferences(worldLocalStorage, next);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: PointerEvent) => {
      const w = Math.min(
        MAX_SIDEBAR,
        Math.max(MIN_SIDEBAR, startW + (ev.clientX - startX)),
      );
      setSidebarWidth(w);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  return {
    ...ctx,
    notice,
    setInspectorView,
    setInspectorDock,
    clearInspectorDetail,
    resizeInspectorWithKeyboard,
    startInspectorResize,
    startResize,
  };
}
