import { memo, useMemo } from "react";
import { useAgentProfiles } from "../agentProfiles";
import { townCivicSigns } from "./townCivicSigns";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import { useTownUniversityInPlace } from "./TownUniversityInPlace";
import { townUniversityLot } from "./townUniversityLot";
import "./townUniversitySign.css";

/**
 * The University's sign (openspec agent-university D2, D10): how many saved
 * agents stand in its Hiring hall, opening the University in place. It is
 * the building's keyboard target; a press on the building opens it too
 * (townPlaces.ts), and so does the town center's Buildings ring.
 */
export const TownUniversity = memo(function TownUniversity({
  layout,
}: {
  layout: TownLayout;
}) {
  const { center } = layout;
  const lot = useMemo(
    () => townUniversityLot({ center }),
    // The lot follows the center's place only.
    // biome-ignore lint/correctness/useExhaustiveDependencies: see above
    [center.x, center.w, center.street],
  );
  const open = useTownUniversityInPlace(lot);
  const profiles = useAgentProfiles().document?.profiles;
  const at = townCivicSigns(layout, T).university;
  const count = profiles?.length ?? 0;
  const text = profiles
    ? count
      ? `${count} saved agent${count === 1 ? "" : "s"}`
      : "No saved agents yet"
    : "…";
  return (
    <button
      type="button"
      className="town-university-sign"
      data-town-place="university"
      data-help="town.university"
      data-empty={count ? undefined : true}
      data-from-right={at.fromRight || undefined}
      style={{ left: at.x, top: at.y }}
      aria-label={`University: ${text}. Hire an agent or open the colleges`}
      disabled={!open}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        open?.({ from: "sign" });
      }}
    >
      <span className="town-university-sign-title" aria-hidden="true">
        UNIVERSITY
      </span>
      <span className="town-university-sign-count" aria-hidden="true">
        {text}
      </span>
    </button>
  );
});
