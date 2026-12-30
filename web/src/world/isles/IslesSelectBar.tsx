import { BoxSelect, X } from "lucide-react";
import "./islesSelectBar.css";

/**
 * What the hands are doing, in words, with the ways out of it: a phone's
 * Select button; how many agents are selected; and, once Move or message is
 * pressed, that the next tap says where or about what. On a desktop it
 * stands only while several agents are selected.
 */
export function IslesSelectBar({
  phone,
  names,
  selecting,
  placing,
  onSelecting,
  onPlace,
  onList,
  onClear,
  onCancel,
}: {
  phone: boolean;
  /** The selected agents' names. */
  names: readonly string[];
  selecting: boolean;
  placing: boolean;
  onSelecting(on: boolean): void;
  onPlace(): void;
  /** One agent's places as a list, as Move's menu; absent for several. */
  onList: (() => void) | null;
  onClear(): void;
  onCancel(): void;
}) {
  const several = names.length > 1;
  const who = several ? `${names.length} agents` : (names[0] ?? "");
  if (placing)
    return (
      <div className="isles-select-bar" role="group" aria-label="Where to">
        <span role="status">
          {several
            ? `Tap a room for ${who}, or a truck or agent to write about`
            : `Tap where ${who} goes, or what to write about`}
        </span>
        {onList ? (
          <button type="button" onClick={onList}>
            List
          </button>
        ) : null}
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    );
  if (!selecting && names.length < (phone ? 1 : 2))
    return phone ? (
      <button
        type="button"
        className="isles-select-bar isles-select-button"
        onClick={() => onSelecting(true)}
      >
        <BoxSelect aria-hidden="true" />
        Select
      </button>
    ) : null;
  return (
    <div className="isles-select-bar" role="group" aria-label="Selection">
      <span role="status">
        {names.length
          ? `${who} selected`
          : "Draw round agents, or tap them. Two fingers move the map"}
      </span>
      {names.length ? (
        <button type="button" onClick={onPlace}>
          Move or message
        </button>
      ) : null}
      <button
        type="button"
        aria-label={selecting ? "Stop selecting" : "Clear the selection"}
        onClick={() => {
          onClear();
          onSelecting(false);
        }}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
}
