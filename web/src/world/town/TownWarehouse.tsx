import { clock } from "../../clock";
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
} from "react";
import type { WorldSourcesSnapshot } from "../../../../shared/worldSources";
import { HoverTip } from "../HoverTip";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import {
  TOWN_WAREHOUSE_SLOTS,
  TOWN_WAREHOUSE_YARD_ROWS,
  townWarehouseCountParts,
  townWarehouseLabel,
  townWarehouseLot,
  townWarehouseName,
  townWarehouse,
  townWarehouseSignText,
  townWarehouseSlot,
  type TownWarehouse as Office,
  type TownWarehouseParcel,
} from "./townWarehouseModel";
import { useTownWarehouseSources } from "./townWarehouseFixture";
import type { TownRendererHandle } from "./townRenderer";
import { TownIntegrationsWindow } from "./TownIntegrationsWindow";
import { useTownWarehouseInside } from "./TownWarehouseInside";
import { useTownPlace } from "./useTownPlace";
import { townCrateUrl, type TownCrateState } from "./townHarbourArt";
import "./townWarehouse.css";

/** A crate's painted art as a background. */
const crateArt = (state: TownCrateState) => {
  const url = townCrateUrl(state);
  return url ? `url("${url}")` : undefined;
};

/** How long a parcel takes to leave the yard (townWarehouse.css). */
export const TOWN_WAREHOUSE_LEAVE_MS = 1_400;

/** A parcel leaving the yard: carried off when merged, else just gone. */
type Leaving = {
  parcel: TownWarehouseParcel;
  slot: number;
  how: "loaded" | "gone";
};

/**
 * Parcels that left since the last read: merged ones are loaded for the next release, closed or
 * dropped ones simply go. Only parcels that stood in the yard animate; the
 * first read, and a source that closes, animate nothing.
 */
function useLeaving(office: Office, snapshot: WorldSourcesSnapshot) {
  const before =
    useRef<Map<string, { parcel: TownWarehouseParcel; slot: number }>>(null);
  const timers = useRef(new Set<number>());
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  useEffect(() => {
    if (office.status !== "open") {
      before.current = null;
      return;
    }
    const prev = before.current;
    const yard = yardSlots(office.parcels.length);
    before.current = new Map(
      office.parcels
        .slice(0, yard)
        .map((parcel, slot) => [parcel.key, { parcel, slot }]),
    );
    if (!prev) return;
    const open = new Set(office.parcels.map((parcel) => parcel.key));
    const merged = new Set(
      snapshot.items
        .filter((item) => item.lane === "merged")
        .map((item) => item.key),
    );
    const batch: Leaving[] = [...prev.values()]
      .filter(({ parcel }) => !open.has(parcel.key))
      .map((entry) => ({
        ...entry,
        how: merged.has(entry.parcel.key) ? "loaded" : "gone",
      }));
    if (!batch.length) return;
    setLeaving((list) => [...list, ...batch]);
    const timer = clock.setTimeout(() => {
      timers.current.delete(timer);
      setLeaving((list) => list.filter((entry) => !batch.includes(entry)));
    }, TOWN_WAREHOUSE_LEAVE_MS);
    timers.current.add(timer);
  }, [office, snapshot]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clock.clearTimeout(timer);
    };
  }, []);
  return leaving;
}

/** How many parcels stand in the yard; the rest make the "+N" pile. */
const yardSlots = (count: number) =>
  count > TOWN_WAREHOUSE_SLOTS ? TOWN_WAREHOUSE_SLOTS - 1 : count;

/** The counts in words, for the sign's name. */
function spoken(office: Office) {
  if (office.status !== "open" || office.stale)
    return townWarehouseSignText(office);
  return townWarehouseCountParts(office.counts)
    .map((part) =>
      part.state === "ready" ? `${part.count} ready to merge` : part.text,
    )
    .join(", ");
}

/**
 * Town's warehouse (#760, moved to the harbour by #1028): your open pull
 * requests as parcels in its sorting yard, coloured by the bay World sorted
 * each into, ready to merge first. Its sign counts them without hovering.
 * On a narrow (phone) town it stands on the shore too, right of the
 * buildings and the civic row, with the same sign (#1351). The building, its
 * sign, a parcel and the "+N" pile open the warehouse in place
 * (TownWarehouseInside.tsx), a parcel with its pull request already open;
 * while GitHub is off or signed out they open Integrations instead.
 */
export const TownWarehouse = memo(function TownWarehouse({
  layout,
  renderer,
}: {
  layout: TownLayout;
  /** Brings a focused parcel into view. */
  renderer: { readonly current: TownRendererHandle | null };
}) {
  const snapshot = useTownWarehouseSources();
  const office = townWarehouse(snapshot);
  const leaving = useLeaving(office, snapshot);
  // Integrations at the GitHub row, in Town's one window (#1170).
  const [connecting, setConnecting] = useState(false);
  const openConnect = useCallback(() => setConnecting(true), []);
  const enter = useTownWarehouseInside({
    layout,
    snapshot,
    office,
    now: clock.now(),
  });
  const yardRef = useRef<HTMLDivElement | null>(null);
  /** Keyboard focus on an off-screen parcel or sign pans it into view. */
  const reveal = (event: FocusEvent<HTMLElement>) => {
    const handle = renderer.current;
    const target = event.currentTarget;
    if (!handle || !focusVisible(target)) return;
    const box = target.getBoundingClientRect();
    const { width, height } = handle.camera.viewport;
    const margin = 80;
    if (
      box.left > margin &&
      box.top > margin &&
      box.right < width - margin &&
      box.bottom < height - margin
    )
      return;
    const lot = townWarehouseLot(layout);
    const at = { x: (lot.x + lot.w / 2) * T, y: lot.yardY * T };
    handle.camera.flyTo(at.x, at.y, handle.camera.z, 0.4);
    handle.invalidate("focus");
  };
  const lot = townWarehouseLot(layout);
  const parcels = office.status === "open" ? office.parcels : [];
  const shown = parcels.slice(0, yardSlots(parcels.length));
  const pile = parcels.slice(shown.length);
  const quiet = office.status !== "open";
  const connect = office.status === "off" || office.status === "closed";
  // Open in place, the building wins (useTownPlaceInPlace); while GitHub is
  // off or signed out it opens Integrations, as the sign does (#1170), and
  // nothing while it is loading.
  useTownPlace("warehouse", connect ? openConnect : null);
  return (
    <>
      <button
        type="button"
        className="town-warehouse-sign"
        data-town-place="warehouse"
        data-help="town.warehouse"
        data-quiet={quiet || undefined}
        style={{ left: (lot.x + lot.w) * T - 12, top: lot.y * T + 34 }}
        aria-label={`Warehouse: ${spoken(office)}${enter ? ". Open the warehouse" : ""}`}
        title={quiet && office.status === "closed" ? office.detail : undefined}
        onPointerDown={(event) => event.stopPropagation()}
        onFocus={reveal}
        onClick={(event) => {
          event.stopPropagation();
          if (connect) openConnect();
          else if (enter) enter();
          else
            yardRef.current
              ?.querySelector<HTMLElement>(".town-warehouse-parcel")
              ?.focus();
        }}
      >
        <span className="town-warehouse-sign-title" aria-hidden="true">
          WAREHOUSE
        </span>
        <SignCounts office={office} />
      </button>
      <div
        ref={yardRef}
        className="town-warehouse-yard"
        role="group"
        aria-label="Warehouse yard"
        style={{
          left: lot.x * T,
          top: lot.yardY * T,
          width: lot.w * T,
          height: TOWN_WAREHOUSE_YARD_ROWS * T,
        }}
      >
        {shown.map((parcel, index) => {
          const at = townWarehouseSlot(index);
          return (
            <button
              key={parcel.key}
              type="button"
              className="town-warehouse-parcel"
              data-state={parcel.state}
              style={{
                left: at.x,
                top: at.y,
                backgroundImage: crateArt(parcel.state),
              }}
              aria-label={`${townWarehouseLabel(parcel)}. Open pull request`}
              onPointerDown={(event) => event.stopPropagation()}
              onFocus={reveal}
              onClick={(event) => {
                event.stopPropagation();
                enter?.(parcel.key);
              }}
            >
              <HoverTip className="town-warehouse-label" aria-hidden="true">
                <b>{townWarehouseName(parcel)}</b>
                <span>
                  {parcel.repo} · {parcel.why}
                </span>
              </HoverTip>
            </button>
          );
        })}
        {pile.length ? (
          <button
            type="button"
            className="town-warehouse-pile"
            style={{
              left: townWarehouseSlot(shown.length).x,
              top: townWarehouseSlot(shown.length).y,
            }}
            aria-label={`${pile.length} more pull requests. Open the warehouse`}
            onPointerDown={(event) => event.stopPropagation()}
            onFocus={reveal}
            onClick={(event) => {
              event.stopPropagation();
              enter?.();
            }}
          >
            +{pile.length}
          </button>
        ) : null}
        {leaving
          .filter((entry) => entry.slot < TOWN_WAREHOUSE_SLOTS)
          .map((entry) => {
            const at = townWarehouseSlot(entry.slot);
            return (
              <span
                key={`left:${entry.parcel.key}`}
                className="town-warehouse-parcel"
                data-state={entry.parcel.state}
                data-leaving={entry.how}
                style={{
                  left: at.x,
                  top: at.y,
                  backgroundImage: crateArt(entry.parcel.state),
                }}
                aria-hidden="true"
              />
            );
          })}
        <span className="town-warehouse-announce" role="status">
          {leaving
            .map(
              (entry) =>
                `${townWarehouseName(entry.parcel)} ${entry.how === "loaded" ? "merged" : "left the warehouse"}.`,
            )
            .join(" ")}
        </span>
      </div>
      {connecting ? (
        <TownIntegrationsWindow onClose={() => setConnecting(false)} />
      ) : null}
    </>
  );
});

function focusVisible(element: HTMLElement) {
  try {
    return element.matches(":focus-visible");
  } catch {
    return false;
  }
}

/** The sign's second line: counts by state, or what stands in for them. */
function SignCounts({ office }: { office: Office }) {
  if (office.status !== "open" || office.stale)
    return (
      <span className="town-warehouse-sign-counts" aria-hidden="true">
        {townWarehouseSignText(office)}
      </span>
    );
  return (
    <span className="town-warehouse-sign-counts" aria-hidden="true">
      {townWarehouseCountParts(office.counts).map((part) => (
        <span key={part.state} data-state={part.state}>
          <i aria-hidden="true" />
          {part.text}
        </span>
      ))}
    </span>
  );
}
