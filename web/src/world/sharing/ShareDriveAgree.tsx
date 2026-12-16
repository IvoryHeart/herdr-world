import { useState } from "react";
import type { DriveScope } from "../../../../shared/shareDrivers";
import type { Person } from "../../../../shared/shareTasks";

/** The two scopes an owner can agree to, each on its own (design D9). */
const SCOPES: { scope: DriveScope; label: string }[] = [
  { scope: "drive:prompt", label: "Prompts" },
  { scope: "drive:approve", label: "Approvals" },
];

/**
 * An agent's owner lets one named person drive that run of it: the person
 * from those the share already names, and which scopes. Only the callback
 * sends.
 */
export function ShareDriveAgree({
  people,
  disabled,
  onAgree,
}: {
  people: Person[];
  disabled: boolean;
  onAgree: (to: Person, scopes: DriveScope[]) => void;
}) {
  const [chosen, setChosen] = useState("");
  const [scopes, setScopes] = useState<DriveScope[]>(
    SCOPES.map((each) => each.scope),
  );
  if (!people.length)
    return (
      <small className="muted" data-share-drive-agree="unavailable">
        Can't agree to anyone yet: no one else appears in this share.
      </small>
    );
  const person = people.find((each) => each.world === chosen);
  return (
    <span className="world-share-drive-agree">
      <select
        aria-label="Let this person drive your agent"
        value={chosen}
        disabled={disabled}
        onChange={(event) => setChosen(event.target.value)}
      >
        <option value="">Agree to…</option>
        {people.map((each) => (
          <option key={each.world} value={each.world}>
            {each.name}
          </option>
        ))}
      </select>
      {SCOPES.map(({ scope, label }) => (
        <label key={scope}>
          <input
            type="checkbox"
            checked={scopes.includes(scope)}
            disabled={disabled}
            onChange={(event) =>
              setScopes(
                SCOPES.map((each) => each.scope).filter((each) =>
                  each === scope ? event.target.checked : scopes.includes(each),
                ),
              )
            }
          />
          {label}
        </label>
      ))}
      <button
        type="button"
        className="ghost"
        disabled={disabled || !person || !scopes.length}
        onClick={() => person && onAgree(person, scopes)}
      >
        Agree
      </button>
    </span>
  );
}
