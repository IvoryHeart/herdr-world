import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AgentRow } from "../../components/WorkspaceAgentRows";
import { OperationalContext } from "../../store";
import type { Pane } from "../../types";

/**
 * The primary title of the Spaces row (AgentRow) for `pane`, rendered the
 * way the navigator renders it inside its host's OperationalContext. The
 * cross-view test reads names from the rendered row, not its source rows.
 */
export function spacesRowTitle(connectionId: string, pane: Pane): string {
  const markup = renderToStaticMarkup(
    createElement(
      OperationalContext.Provider,
      { value: { connectionId, runtimeGeneration: 1 } },
      createElement(AgentRow, { pane, selected: false, showPaneId: false }),
    ),
  );
  const title = /class="agent-title-label">([^<]*)/.exec(markup)?.[1];
  if (title === undefined) throw new Error("Spaces row has no title");
  return title;
}
