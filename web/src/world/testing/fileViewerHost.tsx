import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { FileViewerSpace } from "../fileViewer/fileViewerRead";
import {
  FileViewerStoreContext,
  createFileViewerStore,
  useFileViewerState,
} from "../fileViewer/fileViewerState";
import { FileViewerPaneView } from "../fileViewer/FileViewerWindows";

/**
 * The file viewer window's body for a fixture without World's window layer
 * (where a WorldPanel renders nothing): files the fixture opens show in
 * `element`, read exactly as the viewer window reads them. `setSpaces`
 * republishes the rooms, as a host going stale or current again does.
 */
export function createFileViewerTestHost(
  spaces: readonly FileViewerSpace[],
  parent: HTMLElement = document.body,
) {
  const element = document.createElement("section");
  element.setAttribute("aria-label", "File viewer");
  element.style.cssText =
    "height:60vh;width:96vw;position:relative;display:flex;flex-direction:column";
  parent.append(element);
  const store = createFileViewerStore(null);
  let published = spaces;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const setSpaces = (next: readonly FileViewerSpace[]) => {
    published = next;
    for (const listener of listeners) listener();
  };
  function Panes() {
    const state = useFileViewerState(store);
    const current = useSyncExternalStore(subscribe, () => published);
    return createPortal(
      state.open.map((key) => {
        const pane = state.panes.find((entry) => entry.key === key);
        return pane ? (
          <FileViewerPaneView
            key={key}
            pane={pane}
            spaces={current}
            store={store}
          />
        ) : null;
      }),
      element,
    );
  }
  function Provider({ children }: { children: ReactNode }) {
    return (
      <FileViewerStoreContext.Provider value={store}>
        <Panes />
        {children}
      </FileViewerStoreContext.Provider>
    );
  }
  return {
    element,
    store,
    Provider,
    setSpaces,
    dispose: () => element.remove(),
  };
}
