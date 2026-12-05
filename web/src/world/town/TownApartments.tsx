import { memo, useMemo } from "react";
import { openApartments } from "../places/apartments/apartmentsStore";
import {
  useApartmentCounts,
  useApartmentPage,
} from "../places/apartments/useApartmentBlocks";
import { useTownApartmentsInPlace } from "./TownApartmentsInPlace";
import {
  townApartmentsArrivalQuery,
  townApartmentsCount,
  useTownApartmentsArrivals,
} from "./townApartmentsArrivals";
import {
  type TownApartmentsLot,
  townApartmentsDoor,
  townApartmentsLot,
} from "./townApartmentsLot";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import { useTownPlace } from "./useTownPlace";
import "./townApartmentsSign.css";

const openTownApartments = () => openApartments();

/**
 * The apartment building's sign (#1011): how many finished agents live
 * there (World's published count), opening Apartments in place
 * (town-apartments-blocks). A town too small for the building opens the
 * Apartments window from the town center's ring instead, as Board's hub
 * does. Each agent the bus brings counts as it walks in at the door, and
 * the count pops.
 */
export const TownApartments = memo(function TownApartments({
  layout,
}: {
  layout: TownLayout;
}) {
  const lot = townApartmentsLot(layout);
  // The ring's window when Town stands no building (#1261); the building's
  // in-place opener wins over it while the building stands.
  useTownPlace("apartments", openTownApartments);
  return lot ? <TownApartmentsBuilding lot={lot} /> : null;
});

const TownApartmentsBuilding = memo(function TownApartmentsBuilding({
  lot,
}: {
  lot: TownApartmentsLot;
}) {
  const counts = useApartmentCounts();
  const { pending, now } = useTownApartmentsArrivals();
  // Only while agents walk in: which of them Apartments lists already. The
  // sign reads no residents otherwise (#1740).
  const listed =
    useApartmentPage(townApartmentsArrivalQuery(pending, now)).result?.listed ??
    [];
  const { x, y, w, h } = lot;
  const box = useMemo(
    () => ({ x0: x * T, y0: y * T - T, x1: (x + w) * T, y1: (y + h) * T }),
    [x, y, w, h],
  );
  const door = useMemo(() => townApartmentsDoor({ x, y, w, h }), [x, y, w, h]);
  const open = useTownApartmentsInPlace({ box, door, counts });
  const press = () => (open ? open({ from: "sign" }) : openTownApartments());
  const count = townApartmentsCount(counts?.total ?? 0, listed, pending, now);
  // While World's first census still reads the hosts' histories, the sign
  // says so rather than show a number that keeps climbing.
  const reading = counts?.reading === true;
  const text = reading
    ? "Still reading…"
    : count
      ? `${count} resident${count === 1 ? "" : "s"}`
      : counts
        ? "No one yet"
        : "…";
  return (
    <button
      type="button"
      className="town-apartments-sign"
      data-town-place="apartments"
      data-help="town.apartments"
      data-empty={count || reading ? undefined : true}
      data-count={count}
      data-reading={reading ? "" : undefined}
      style={{ left: (lot.x + lot.w / 2) * T, top: lot.y * T + 6 }}
      aria-label={`Apartments: ${reading ? "still reading past agents" : count ? text : "no residents yet"}. Open Apartments`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        press();
      }}
    >
      <span className="town-apartments-title" aria-hidden="true">
        APARTMENTS
      </span>
      <span
        // A new key each count replays its pop as one more moves in.
        key={reading ? "reading" : count}
        className="town-apartments-count"
        data-pop={pending.length ? "" : undefined}
        aria-hidden="true"
      >
        {text}
      </span>
    </button>
  );
});
