/**
 * The profile editor's look and chime fields; ProfileEditor fills them from
 * its own draft for both its Look tab and the University's diploma.
 */

import { Volume2 } from "lucide-react";
import { TIMBRE_LABELS, TIMBRES, type Timbre } from "../../../shared/chimes";
import { chimeDevice } from "../chimes/chimeCenter";
import { previewChime } from "../chimes/player";

const LABELS: Record<string, string> = {
  short: "Short",
  long: "Long",
  bun: "Bun",
  cap: "Cap",
  shaved: "Shaved",
  shirt: "Shirt",
  hoodie: "Hoodie",
  coat: "Lab coat",
  dress: "Dress",
  captain: "Captain",
  none: "None",
  glasses: "Glasses",
  headset: "Headset",
  scarf: "Scarf",
  badge: "Badge",
  pencil: "Pencil",
};

export function LookSwatches({
  label,
  values,
  current,
  onPick,
}: {
  label: string;
  values: readonly string[];
  current: string;
  onPick(value: string): void;
}) {
  return (
    <div className="agent-field">
      <span>{label}</span>
      <div className="profile-swatches" role="group" aria-label={label}>
        {values.map((value) => (
          <button
            key={value}
            type="button"
            style={{ background: value }}
            aria-label={`${label} ${value}`}
            aria-pressed={current === value}
            onClick={() => onPick(value)}
          />
        ))}
      </div>
    </div>
  );
}

export function LookOptions<T extends string>({
  label,
  values,
  current,
  onPick,
}: {
  label: string;
  values: readonly T[];
  current: T;
  onPick(value: T): void;
}) {
  return (
    <div className="agent-field">
      <span>{label}</span>
      <div className="profile-chips" role="group" aria-label={label}>
        {values.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={current === value}
            onClick={() => onPick(value)}
          >
            {LABELS[value] ?? value}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The profile's chime: its class's default, or one of World's sounds except
 * the Town master's, which is the master's alone.
 */
export function ChimeField({
  current,
  master,
  crew,
  onPick,
}: {
  current: Timbre | null;
  master: Timbre;
  crew: Timbre;
  onPick(chime: Timbre | null): void;
}) {
  return (
    <div className="agent-field">
      <span>Chime</span>
      <div className="profile-chime">
        <select
          aria-label="Chime"
          value={current ?? ""}
          onChange={(event) =>
            onPick((event.target.value || null) as Timbre | null)
          }
        >
          <option value="">Class default ({TIMBRE_LABELS[crew]})</option>
          {TIMBRES.filter((timbre) => timbre !== master).map((timbre) => (
            <option key={timbre} value={timbre}>
              {TIMBRE_LABELS[timbre]}
            </option>
          ))}
        </select>
        <button
          type="button"
          title="Play its needs-you chime"
          onClick={() =>
            void previewChime(
              current ?? crew,
              "needs_you",
              chimeDevice().volume,
            )
          }
        >
          <Volume2 size={13} aria-hidden="true" /> Preview
        </button>
      </div>
      <small>
        Agents launched from this profile chime with it. The Town master always
        sounds as {TIMBRE_LABELS[master]}.
      </small>
    </div>
  );
}
