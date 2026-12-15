import { TriangleAlert } from "lucide-react";
import {
  networkNote,
  SHARE_NETWORK_WORDS,
  SHARE_NETWORKS,
  type ShareNetwork,
} from "../../../../shared/containerShare";

/**
 * A shared container's outbound network (design D11): no network unless the
 * person chooses internet access, with what each means said beside it.
 */
export function NetworkField({
  network,
  disabled,
  onChange,
}: {
  network: ShareNetwork;
  disabled: boolean;
  onChange: (network: ShareNetwork) => void;
}) {
  return (
    <fieldset className="form-field share-access" data-field="network">
      <legend>Network</legend>
      {SHARE_NETWORKS.map((each) => (
        <label key={each}>
          <input
            type="radio"
            name="share-network"
            value={each}
            checked={network === each}
            disabled={disabled}
            onChange={() => onChange(each)}
          />
          {SHARE_NETWORK_WORDS[each]}
          {each === "none" ? " (default)" : ""}
        </label>
      ))}
      <NetworkNote network={network} />
    </fieldset>
  );
}

/** What a network setting means inside, as a warning when it lets anything out. */
export function NetworkNote({ network }: { network: ShareNetwork }) {
  return (
    <p
      className={network === "internet" ? "share-warning" : "share-note"}
      role="note"
      data-network-note={network}
    >
      {network === "internet" ? (
        <TriangleAlert size={13} aria-hidden="true" />
      ) : null}{" "}
      {networkNote(network)}
    </p>
  );
}
