import type { ShareScope } from "../../../../shared/shareGrants";
import { mayTick, toggled } from "./shareGrantForm";
import { scopeChoices } from "./shareScopeWords";

/**
 * What the other person may do: one checkbox for every permission World
 * knows, each with one sentence. The list is `SHARE_SCOPES`, so a new
 * permission appears here by itself once it has its words.
 */
export function ScopeFields({
  scopes,
  problem,
  disabled,
  onChange,
}: {
  scopes: readonly ShareScope[];
  problem?: string;
  disabled: boolean;
  onChange: (scopes: ShareScope[]) => void;
}) {
  return (
    <fieldset className="form-field share-scopes" data-field="scopes">
      <legend>What they may do</legend>
      {scopeChoices().map(({ scope, words }) => (
        <label key={scope} data-scope={scope}>
          <input
            type="checkbox"
            checked={scopes.includes(scope)}
            disabled={disabled || !mayTick(scopes, scope)}
            onChange={() => onChange(toggled(scopes, scope))}
          />
          <span>
            <strong>{words.label}</strong>
            <small>{words.sentence}</small>
          </span>
        </label>
      ))}
      {problem ? (
        <small className="modal-error" role="alert">
          {problem}
        </small>
      ) : null}
    </fieldset>
  );
}
