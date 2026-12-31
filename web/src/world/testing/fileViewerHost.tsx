import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import type { FileViewerSpace } from "../fileViewer/fileViewerRead";
import {
  FileViewerStoreContext,
  createFileViewerStore,
  useFileViewerState,
} from "../fileViewer/fileViewerState";
import { FileViewerRoomView } from "../fileViewer/FileViewerWindows";

/**
 * The file viewer window's body for a fixture without World's window layer
 * (where a WorldPanel renders nothing): files the fixture opens show in
 * `element`, read exactly as the viewer window reads them.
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
  function Rooms() {
    const state = useFileViewerState(store);
    return createPortal(
      state.open.map((key) => {
        const room = state.rooms.find((entry) => entry.key === key);
        return room ? (
          <FileViewerRoomView
            key={key}
            room={room}
            spaces={spaces}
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
        <Rooms />
        {children}
      </FileViewerStoreContext.Provider>
    );
  }
  return { element, store, Provider, dispose: () => element.remove() };
}
