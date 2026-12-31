/** What the keys show over a spatial view: F's letters and the Go to menu. */

import { SHORTCUT_CATALOG } from "../../../shortcutCatalog";
import { useShortcutPreferences } from "../../../shortcutPreferences";
import type { ShortcutId } from "../../../shortcutBindings";
import { playAfter } from "./playKey";
import "./play.css";

export type PlayLetterSpot = {
  key: string;
  label: string;
  x: number;
  y: number;
};

/** A label this far from its thing has a line to it, in pixels. */
const LED = 14;

/**
 * A letter on everything in view; what is typed so far dims the rest. One
 * that made room for others has a line to its thing.
 */
export function PlayLetters({
  spots,
  labels,
  places,
  typed,
}: {
  spots: readonly PlayLetterSpot[];
  labels: ReadonlyMap<string, string>;
  /** Where each label's middle stands (playLetterPlaces). */
  places: ReadonlyMap<string, { x: number; y: number }>;
  typed: string;
}) {
  return (
    <div className="play-letters" role="status" aria-label="Type a letter">
      <svg aria-hidden="true">
        {spots.map(({ key, x, y }) => {
          const at = places.get(key);
          return at && Math.hypot(at.x - x, at.y - y) > LED ? (
            <line
              key={key}
              x1={at.x}
              y1={at.y}
              x2={x}
              y2={y}
              data-off={labels.get(key)?.startsWith(typed) ? undefined : ""}
            />
          ) : null;
        })}
      </svg>
      {spots.map((spot) => {
        const letters = labels.get(spot.key);
        const at = places.get(spot.key);
        if (!letters || !at) return null;
        return (
          <span
            key={spot.key}
            className="play-letter"
            data-off={letters.startsWith(typed) ? undefined : ""}
            style={{ left: at.x, top: at.y }}
            aria-label={`${letters}: ${spot.label}`}
          >
            {letters}
          </span>
        );
      })}
    </div>
  );
}

const SHORT = new Map(
  SHORTCUT_CATALOG.map(({ id, label }) => [id, label] as const),
);

/** What can follow a first step (G), once the player pauses on it. */
export function PlayGoMenu({
  leader,
  islands,
  onPick,
}: {
  leader: string;
  /** The islands by place, for G then a number. */
  islands: readonly string[];
  onPick(id: ShortcutId): void;
}) {
  const { preset } = useShortcutPreferences();
  const rows = playAfter(leader, preset.bindings).flatMap(({ id, key }) => {
    const island = /^stage\.island([1-9])$/.exec(id);
    if (!island)
      return [
        { id, key, label: (SHORT.get(id) ?? id).replace(/^Go to (the )?/, "") },
      ];
    const name = islands[Number(island[1]) - 1];
    return name ? [{ id, key, label: name }] : [];
  });
  return (
    <div className="play-menu" role="group" aria-label="Go to">
      <strong>Go to</strong>
      {rows.map(({ id, key, label }) => (
        <button key={id} type="button" onClick={() => onPick(id)}>
          <kbd aria-hidden="true">{key}</kbd>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
