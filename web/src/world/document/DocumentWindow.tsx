import { Suspense, useEffect, useState } from "react";
import { lazyWithReload } from "../../lazyWithReload";
import type { PlacedWorldDocument } from "../worldOpen";
import { WORLD_DOCUMENT_OPEN_EVENT } from "./documentEvents";

// The reader loads when a document first opens, not with the view.
const DocumentBody = lazyWithReload("world-document", () =>
  import("./DocumentBody").then((module) => ({
    default: module.DocumentBody,
  })),
);

/**
 * The window `herdr-world open doc` opens (#1975), mounted inside the
 * WorldPanels provider by WorldControlPlane: one document at a time, the
 * newest opened replacing the one shown.
 */
export function DocumentWindow() {
  const [target, setTarget] = useState<PlacedWorldDocument | null>(null);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const onOpen = (event: Event) => {
      setTarget((event as CustomEvent<PlacedWorldDocument>).detail);
      setRequest((value) => value + 1);
    };
    window.addEventListener(WORLD_DOCUMENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(WORLD_DOCUMENT_OPEN_EVENT, onOpen);
  }, []);
  return target ? (
    <Suspense fallback={null}>
      <DocumentBody
        target={target}
        request={request}
        onClose={() => setTarget(null)}
      />
    </Suspense>
  ) : null;
}
