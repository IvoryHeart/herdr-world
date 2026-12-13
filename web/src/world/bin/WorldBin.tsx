import { Trash2, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { binActorLabel } from "../../../../shared/bin";
import { useLayer } from "../../layerStack";
import { setBinDock } from "./binDock";
import { binBusLabel, binCloseLabel } from "./binStore";
import { useBinSecondClock } from "./binSecondClock";
import { townBusDemoShown } from "../town/townBusDemo";
import { useWorldBin, worldBinStore } from "./useWorldBin";
import { WORLD_BIN_OPEN_EVENT } from "./worldBinEvents";
import "./bin.css";

const OUTCOME: Record<string, string> = {
  closed: "Closed",
  gone: "Not closed",
  refused: "Not closed",
  uncertain: "May have closed",
};

/**
 * The bin in every view: a chip while it holds agents (always in Town and on
 * Board, where agents are dragged onto it), and its tray (from the chip, or
 * Town's stops and bus) listing who waits with the time the bus is back at Apartments,
 * with Put back and Close now. A stopped bus is let go from the tray, or
 * goes on as the tray closes, or as a page loads with its tray shut. Only Town (`bus`) has a bus to speak of;
 * elsewhere the bin says when it closes what it holds. `dock` (Board's hub)
 * stands beside the chip.
 */
export function WorldBin({
  always = false,
  bus: town = false,
  dock,
}: {
  always?: boolean;
  bus?: boolean;
  dock?: ReactNode;
}) {
  const bin = useWorldBin();
  // ?townBusDemo: Town's stops show the demo's local bus, so Town's chip and
  // tray count down from it too; the tray still lists the service's bin.
  const demo = useSyncExternalStore(
    townBusDemoShown.subscribe,
    townBusDemoShown.get,
    townBusDemoShown.get,
  );
  const timetable = town && demo ? demo : bin;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const held = timetable.entries.length + timetable.closing.length;
  const now = useBinSecondClock(open || held > 0);
  const tray = useRef<HTMLElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  useLayer(open, () => setOpen(false), {
    element: () => tray.current,
    anchors: () => [chip.current],
  });
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(WORLD_BIN_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(WORLD_BIN_OPEN_EVENT, onOpen);
  }, []);
  // A bus stopped from Town opens the tray; closing the tray lets it go on.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (!open) setError(null);
    if (wasOpen.current && !open && worldBinStore().get().bus.stopped)
      void worldBinStore().goBus();
    wasOpen.current = open;
  }, [open]);
  // A stop lasts while a tray is open, and a reload closes the tray: a page
  // whose first read finds the bus stopped, its tray shut, lets it go on
  // (owner try 5).
  const read = useRef(false);
  useEffect(() => {
    if (read.current || !bin.verified) return;
    read.current = true;
    if (bin.bus.stopped && !open) void worldBinStore().goBus();
  }, [bin, open]);
  const act = (run: () => Promise<string | null>) =>
    void run().then((failed) => setError(failed));
  const bus = town ? binBusLabel(timetable, now) : binCloseLabel(bin, now);
  if (!held && !open && !always) return null;
  const chipButton =
    held || always ? (
      <button
        ref={chip}
        type="button"
        className="world-bin-chip"
        // Drag an agent here to put it in the bin (Town and Board).
        data-bin-drop=""
        data-empty={held ? undefined : ""}
        aria-expanded={open}
        aria-label={
          !held
            ? "Bin, empty"
            : town
              ? `Bin, ${held} ${held === 1 ? "agent" : "agents"}, ${bus}`
              : `Bin, cleaning up ${held} ${held === 1 ? "agent" : "agents"}, ${bus}`
        }
        title="Drag an agent here to put it in the bin"
        onClick={() => setOpen((value) => !value)}
      >
        <Trash2 size={15} aria-hidden="true" />
        {!held ? null : town ? (
          <>
            <b>{held}</b>
            <span>{bus}</span>
          </>
        ) : (
          <>
            Cleaning up <b>{held}</b>
          </>
        )}
      </button>
    ) : null;
  return (
    <>
      {dock && chipButton ? (
        <div ref={setBinDock} className="world-bin-dock">
          {dock}
          {chipButton}
        </div>
      ) : (
        chipButton
      )}
      {open ? (
        <section
          ref={tray}
          className="world-bin-tray"
          role="dialog"
          aria-label="Bin"
        >
          <header>
            <strong>Bin</strong>
            <span>{bus}</span>
            {bin.bus.stopped ? (
              <button
                type="button"
                className="world-bin-go"
                onClick={() => act(() => worldBinStore().goBus())}
              >
                {town ? "Let the bus go" : "Go on"}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Close the bin"
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </header>
          {bin.entries.length + bin.closing.length ? (
            <ul>
              {bin.entries.map((entry) => (
                <li key={entry.id} data-bin-entry={entry.id}>
                  <span>
                    <b>{entry.label}</b>
                    <small>
                      {town
                        ? entry.riding && !bin.yet?.includes(entry.id)
                          ? "On the bus; closes at Apartments"
                          : "Waiting for the bus"
                        : entry.riding
                          ? "Closing soon"
                          : "Waiting to close"}
                      {entry.by ? ` · from ${binActorLabel(entry.by)}` : ""}
                    </small>
                  </span>
                  <button
                    type="button"
                    onClick={() => act(() => worldBinStore().restore(entry.id))}
                  >
                    Put back
                  </button>
                  <button
                    type="button"
                    className="world-bin-close-now"
                    onClick={() =>
                      act(() => worldBinStore().closeNow([entry.id]))
                    }
                  >
                    Close now
                  </button>
                </li>
              ))}
              {bin.closing.map((entry) => (
                <li key={entry.id} data-bin-entry={entry.id}>
                  <span>
                    <b>{entry.label}</b>
                    <small>
                      Closing…
                      {entry.by ? ` · from ${binActorLabel(entry.by)}` : ""}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="world-bin-empty">
              {town
                ? "The bin is empty. Drag an agent onto the bin or a bus stop, or use its window's ⋯ menu."
                : "The bin is empty. Drag an agent onto the bin, or use its window's ⋯ menu."}
            </p>
          )}
          {error ? (
            <p className="world-bin-error" role="alert">
              {error}
            </p>
          ) : null}
          {bin.outcomes.length ? (
            <ol className="world-bin-outcomes" aria-label="Recent">
              {bin.outcomes
                .slice(-3)
                .reverse()
                .map((outcome) => (
                  <li key={outcome.id} data-result={outcome.result}>
                    <b>{outcome.label}</b> {OUTCOME[outcome.result]}
                    {outcome.detail ? `: ${outcome.detail}` : ""}
                    {outcome.by
                      ? ` (put in from ${binActorLabel(outcome.by)})`
                      : ""}
                  </li>
                ))}
            </ol>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
