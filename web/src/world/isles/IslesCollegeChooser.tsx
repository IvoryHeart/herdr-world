import { useSyncExternalStore } from "react";
import type { InPlaceDriver } from "../spatial/inPlace";

/**
 * The University's colleges in its path, as the prototype's "All colleges"
 * chooser: on its upper level, choosing a college frames its floor and
 * "All colleges" the whole tower. Its colleges are the level's plaques
 * (`college:<harness>`), named as their cards are.
 */
export function IslesCollegeChooser({ driver }: { driver: InPlaceDriver }) {
  const { state } = driver;
  useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  const open = state.open;
  if (open?.place.key !== "university" || open.level !== 2) return null;
  const colleges = (driver.place("university")?.controls(2, null) ?? [])
    .filter((control) => control.id.startsWith("college:"))
    .map((control) => ({
      kind: control.id.slice("college:".length),
      name: control.card?.title ?? control.label,
    }));
  if (!colleges.length) return null;
  const chosen = colleges.some((college) => college.kind === open.target)
    ? open.target!
    : "";
  return (
    <select
      aria-label="Go to a college"
      value={chosen}
      onChange={(event) => driver.stepTo(2, event.currentTarget.value || null)}
    >
      <option value="">All colleges</option>
      {colleges.map((college) => (
        <option key={college.kind} value={college.kind}>
          {college.name}
        </option>
      ))}
    </select>
  );
}
