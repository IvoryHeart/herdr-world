import { useMemo, useState } from "react";
import type { WorldObjectNode } from "../worldObject";
import type { WorldView } from "../worldViewRouting";
import { codeOpenOf, requestCodeOpen } from "./codeOpenRequest";
import { readCodeNavigatorHidden, writeCodeNavigatorHidden } from "./codeWidth";

/**
 * Code in World's frame (#1942), for WorldFoundationApp.tsx: while Code is
 * in front the navigator's room or agent switches its project, World's
 * terminal tab strip hides and the navigator folds on its own remembered
 * choice (codeWidth.ts). Bringing Code to the front is useViewRequests.ts.
 */
export function useCodeFront(view: WorldView) {
  const [hidden, setHidden] = useState(() => readCodeNavigatorHidden());
  const navigatorFold = useMemo(
    () => ({
      hidden,
      onChange: (next: boolean) => {
        setHidden(next);
        writeCodeNavigatorHidden(next);
      },
    }),
    [hidden],
  );
  return {
    shell: {
      tabBarHidden: view === "code",
      navigatorFold: view === "code" ? navigatorFold : null,
    },
    /** A room's menu: Open in Code opens its project's IDE. */
    openInCode(node: WorldObjectNode) {
      requestCodeOpen({ ...codeOpenOf(node), open: true });
    },
    /** The navigator's choice while Code is in front: only switches. */
    follow(node: WorldObjectNode, requestedView: unknown) {
      if (view === "code" && !requestedView && node.kind !== "host")
        requestCodeOpen(codeOpenOf(node));
    },
  };
}
