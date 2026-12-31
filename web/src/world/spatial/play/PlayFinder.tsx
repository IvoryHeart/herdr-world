/**
 * What the bottom centre holds while nothing is selected: the four lists
 * the find keys step through, each with its count, and New agent and Find.
 * Desktop only: a phone keeps its own bar and counts.
 */

import type { ShortcutId } from "../../../shortcutBindings";
import type { SpatialQueue, SpatialQueues } from "../next";
import { usePlayKeyText } from "./PlayCard";
import "./play.css";

const FINDS: readonly { queue: SpatialQueue; label: string; id: ShortcutId }[] =
  [
    { queue: "needs", label: "Needs you", id: "town.next" },
    { queue: "finished", label: "Finished", id: "play.finished" },
    { queue: "quiet", label: "Quiet", id: "play.quiet" },
    { queue: "busy", label: "Busy", id: "play.busy" },
  ];

export function PlayFinder({
  queues,
  onStep,
  onNewAgent,
  onFind,
}: {
  queues: SpatialQueues;
  onStep(queue: SpatialQueue): void;
  onNewAgent(): void;
  onFind(): void;
}) {
  const keyText = usePlayKeyText();
  const cap = (id: ShortcutId) => {
    const key = keyText(id);
    return key ? <kbd aria-hidden="true">{key}</kbd> : null;
  };
  return (
    <section
      className="play-card play-finder"
      aria-label="Find"
      data-help="town.keys"
    >
      <div className="play-card-grid" role="group" aria-label="Find">
        {FINDS.map(({ queue, label, id }) => {
          const count = queues[queue].length;
          return (
            <button
              key={queue}
              type="button"
              className="play-button"
              data-queue={queue}
              aria-label={`${label}: ${count}`}
              aria-disabled={count === 0}
              aria-keyshortcuts={keyText(id) ?? undefined}
              onClick={() => onStep(queue)}
            >
              <span>
                {label} <b>{count}</b>
              </span>
              {cap(id)}
            </button>
          );
        })}
        <button
          type="button"
          className="play-button"
          aria-keyshortcuts={keyText("play.newAgent") ?? undefined}
          onClick={onNewAgent}
        >
          <span>New agent</span>
          {cap("play.newAgent")}
        </button>
        <button
          type="button"
          className="play-button"
          aria-keyshortcuts={keyText("command.menu") ?? undefined}
          onClick={onFind}
        >
          <span>Find</span>
          {cap("command.menu")}
        </button>
      </div>
    </section>
  );
}
