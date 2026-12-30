import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../components/ui/popover";
import { townCaveatLine, type TownExpenseCaveat } from "./townExpenses";
import "./townExpenses.css";

/** A hover previews the same rows a click or tap pins open. */
export function TownExpenseCaveats({
  caveats,
  hosts = [],
  className = "town-expenses-notes",
  action,
}: {
  caveats: readonly TownExpenseCaveat[];
  hosts?: readonly { id: string; label: string; detail: string }[];
  className?: string;
  /** A button under the explanations, as City hall's Price settings. */
  action?: { label: string; run: () => void };
}) {
  const [mode, setMode] = useState<"preview" | "pinned" | null>(null);
  // The action leads elsewhere: focus coming back to the trigger as the card
  // closes must not reopen it as a preview over that place (#1918).
  const leaving = useRef(false);
  useEffect(() => {
    if (mode === null) leaving.current = false;
  }, [mode]);
  if (!caveats.length && !hosts.length) return null;
  const line = hosts.length
    ? caveats
        .filter((note) => note.short)
        .map((note) => note.label)
        .join(" · ")
    : townCaveatLine(caveats);
  const open = mode !== null;
  const preview = () => setMode((current) => current ?? "preview");
  const leave = () =>
    setMode((current) => (current === "preview" ? null : current));
  return (
    <Popover
      open={open}
      onOpenChange={(next) => setMode(next ? "pinned" : null)}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`town-expenses-caveats ${className}`}
          title={
            open || hosts.length
              ? undefined
              : caveats.map((caveat) => caveat.explain).join("\n")
          }
          aria-label={`${hosts.length ? "By host. " : ""}${line ? `${line}. ` : ""}About these figures`}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") preview();
          }}
          onPointerLeave={leave}
          onFocus={(event) => {
            if (leaving.current) return;
            if (event.currentTarget.matches(":focus-visible")) preview();
          }}
          onBlur={leave}
          onClick={(event) => {
            if (mode === "preview") {
              event.preventDefault();
              setMode("pinned");
            }
          }}
        >
          {hosts.length ? <b>Hosts</b> : null}
          {line ? <span>{line}</span> : null}
          <Info size={10} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="town-expenses-popover"
        collisionPadding={8}
        aria-label="About these figures"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <dl className="town-expenses-panel town-expenses-explain">
          {hosts.map(({ id, label, detail }) => (
            <div key={id} className="town-expenses-host">
              <dt>{label}</dt>
              <dd>{detail}</dd>
            </div>
          ))}
          {caveats.map(({ label, detail }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{detail}</dd>
            </div>
          ))}
        </dl>
        {action ? (
          <button
            type="button"
            className="town-expenses-action"
            // The card stands above dialogs (z-index), so it closes before
            // the place it opens, such as Settings, appears (#1918).
            onClick={() => {
              leaving.current = true;
              setMode(null);
              action.run();
            }}
          >
            {action.label}
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
