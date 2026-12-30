import { useState } from "react";
import type { ShipyardCatalog } from "../../../../shared/shipyard";
import { requestWorldOpen } from "../worldOpenRequest";
import { SHIPYARD_WORDS as W, shipyardProblemAction } from "./shipyardModel";
import { shipyardStore } from "./shipyardStore";
import "./shipyard.css";

/**
 * Open projects World found no GitHub repository for: each a small red mark
 * with World's one-line reason and, where something can be done here, its
 * button. The Releases tab and the harbour master's hut share it.
 */
export function ShipyardUnresolved({
  catalog,
}: {
  catalog: Pick<ShipyardCatalog, "projects">;
}) {
  const [retrying, setRetrying] = useState(false);
  const unresolved = catalog.projects.filter((project) => project.problem);
  if (!unresolved.length) return null;
  const retry = () => {
    setRetrying(true);
    void shipyardStore.retryProjects().finally(() => setRetrying(false));
  };
  return (
    <ul className="shipyard-unresolved" aria-label={W.unresolved}>
      {unresolved.map(({ name, problem }, index) => {
        const action = shipyardProblemAction(problem!);
        const { room } = problem!;
        const open = () => {
          if (!room) return;
          const { name: label, ...at } = room;
          requestWorldOpen({ kind: "room", ...at, label });
        };
        return (
          <li key={`${name}:${index}`}>
            <i aria-hidden="true" />
            <b>{name}</b>
            <span>{problem!.reason}</span>
            {action === "retry" ? (
              <button type="button" disabled={retrying} onClick={retry}>
                {W.retry}
              </button>
            ) : action === "room" && room ? (
              <button
                type="button"
                aria-label={`${W.openRoom} ${room.name}`}
                onClick={open}
              >
                {W.openRoom}
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
