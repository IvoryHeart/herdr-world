import { type CSSProperties, useEffect, useState } from "react";
import { subscribeLocalStorage, worldLocalStorage } from "../browserStorage";
import {
  DEFAULT_INSPECTOR_NAVIGATION_RATIO,
  inspectorNavigationRatioAtPosition,
  preferencesStorageKey,
  readInspectorPreferences,
  writeInspectorNavigationRatio,
  type InspectorSplitView,
  type WorkspaceInspectorState,
} from "../workspaceResource";

const INSPECTOR_RESOURCE_HORIZONTAL_PADDING = 16;

/** The saved width of Files' and Changes' lists beside what they show. */
export function useInspectorNavigationSplit(
  state: Pick<WorkspaceInspectorState, "scope" | "expanded">,
  hostWidth: number,
  contentResourceKey: string,
) {
  const [navigationPreferences, setNavigationPreferences] = useState(() =>
    readInspectorPreferences(worldLocalStorage, state.scope),
  );
  const defaultNavigationRatio = state.expanded
    ? inspectorNavigationRatioAtPosition(
        300,
        hostWidth - INSPECTOR_RESOURCE_HORIZONTAL_PADDING,
      )
    : DEFAULT_INSPECTOR_NAVIGATION_RATIO;
  const navigationRatios = {
    files: state.expanded
      ? (navigationPreferences.expandedNavigationRatios.files ??
        defaultNavigationRatio)
      : navigationPreferences.filesNavigationRatio,
    changes: state.expanded
      ? (navigationPreferences.expandedNavigationRatios.changes ??
        defaultNavigationRatio)
      : navigationPreferences.changesNavigationRatio,
  };
  const setNavigationRatio = (view: InspectorSplitView, ratio: number) => {
    setNavigationPreferences((current) =>
      state.expanded
        ? {
            ...current,
            expandedNavigationRatios: {
              ...current.expandedNavigationRatios,
              [view]: ratio,
            },
          }
        : {
            ...current,
            [view === "files"
              ? "filesNavigationRatio"
              : "changesNavigationRatio"]: ratio,
          },
    );
  };
  const commitNavigationRatio = (view: InspectorSplitView, ratio: number) => {
    writeInspectorNavigationRatio(
      worldLocalStorage,
      state.scope,
      view,
      ratio,
      state.expanded,
    );
  };
  const splitStyle = (view: InspectorSplitView) =>
    ({
      "--workspace-inspector-navigation-width": `${navigationRatios[view] * 100}%`,
    }) as CSSProperties;
  useEffect(() => {
    const refresh = () =>
      setNavigationPreferences(
        readInspectorPreferences(worldLocalStorage, state.scope),
      );
    refresh();
    return subscribeLocalStorage((key) => {
      if (key === null || key === preferencesStorageKey(state.scope)) refresh();
    });
  }, [contentResourceKey, state.scope]);

  return {
    defaultNavigationRatio,
    navigationRatios,
    setNavigationRatio,
    commitNavigationRatio,
    splitStyle,
  };
}
