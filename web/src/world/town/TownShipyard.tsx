import { clock } from "../../clock";
import { memo, useState, type CSSProperties, type FocusEvent } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../components/ui/popover";
import {
  SHIPYARD_WORDS as W,
  shipyardBeaconWords,
  shipyardShipWords,
  shipyardSignText,
  shipyardView,
  type ShipyardShip,
  type ShipyardView,
} from "../shipyard/shipyardModel";
import {
  shipyardLanes,
  useShipyard,
  type ShipyardState,
} from "../shipyard/shipyardStore";
import {
  TOWN_HARBOUR_BERTHS,
  TOWN_PIER_BOLLARDS,
  TOWN_PIER_SLIPWAY,
  townBerthAt,
  townHarbourLot,
  townHarbourPlaced,
  townHarbourSignRow,
  townLanePierAt,
  townLaneSignAt,
  townLanesShown,
  townLighthouseAt,
  townProjectColor,
  type TownHarbourLot,
} from "./townHarbour";
import {
  TOWN_PIER_ART,
  townFlagUrl,
  townHullUrl,
  townLighthouseUrl,
  townPierUrl,
  townShipUrl,
} from "./townHarbourArt";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import type { TownRendererHandle } from "./townRenderer";
import { useShipArrivals, useTownShipyardPier } from "./TownShipyardPier";
import { useTownWarehouseSources } from "./townWarehouseFixture";
import { townWarehouse } from "./townWarehouseModel";
import "./townHarbour.css";

type Reveal = (event: FocusEvent<HTMLElement>) => void;
/**
 * Walk a project's pier in the harbour opened in place, with a station's
 * card open (`ship:<id>`, `slipway`); null outside Town.
 */
type Walk = ((repo: string, card?: string | null) => void) | null;

/** One project's lane: its repository, colour and pipeline. */
export type TownShipyardLane = {
  repo: string;
  color: string;
  view: ShipyardView;
};
type Lane = TownShipyardLane;

/**
 * The open projects with releases (#1226), in the catalog's order, and a
 * repository typed in the Releases tab while chosen, each with its colour
 * and its own pipeline read from the shared store (#1148). A project gets a
 * lane once a read of its GitHub releases (kept while a later read fails,
 * then shown out of date) lists at least one published release. One not
 * read yet, with no release, or whose GitHub source is off or signed out
 * gets none: it stays in the Releases tab, which says why.
 */
export function townShipyardLanes(state: ShipyardState, now: number): Lane[] {
  if (!state.catalog) return [];
  const lanes: Lane[] = [];
  for (const repo of shipyardLanes(state.catalog, state.manual)) {
    const snapshot = state.snapshots[repo];
    if (!snapshot) continue;
    // A lane whose own read failed keeps its last answer, out of date.
    const error = state.error ?? state.laneErrors[repo] ?? null;
    const view = shipyardView({ ...state, repo, snapshot, error }, now);
    if (view.status !== "open" || !view.ships.length) continue;
    lanes.push({ repo, color: townProjectColor(lanes.length), view });
  }
  return lanes;
}

/** "widgets" for "example-org/widgets": the lane's board. */
const shortName = (repo: string) => repo.slice(repo.indexOf("/") + 1);

/** The lighthouse lamp's tone: main's checks, unknown until GitHub answers. */
const beaconOf = (view: ShipyardView) =>
  view.status === "open" ? view.main.beacon : "unknown";

/**
 * The harbour's sign: how many projects, and how many need a look. Before
 * the catalog answers, or with no project, the chosen pipeline's words.
 */
export function townHarbourSignText(
  lanes: readonly Lane[],
  chosen: ShipyardView,
) {
  if (!lanes.length) return shipyardSignText(chosen);
  const open = lanes.filter((lane) => lane.view.status === "open");
  const failing = open.filter(
    (lane) => lane.view.status === "open" && lane.view.main.beacon === "fail",
  ).length;
  const old = open.filter(
    (lane) => lane.view.status === "open" && lane.view.stale,
  ).length;
  const parts = [`${lanes.length} project${lanes.length === 1 ? "" : "s"}`];
  if (failing) parts.push(`${failing} main failing`);
  if (old) parts.push(`${old} out of date`);
  return parts.join(" · ");
}

/**
 * Town's harbour (#1028): the Shipyard at the town's right-most edge, on
 * open sea. Every project with releases has its own shipping lane, in its
 * own colour, and no other lane or pier is drawn (#1148): a
 * flag and name board at the pier's root, the next release being built on
 * the slipway with the count of merged changes waiting for it, the latest
 * releases moored along the pier (a green pennant while a World here runs
 * one), and main's checks in the lighthouse at the pier's head, past the
 * last berth and drawn above every ship (#1148). The sign opens the harbour
 * in place (TownShipyardPier.tsx, #1594); a board, a hull or a ship walks
 * that project's pier, the hull and a ship with their card open. Open pull
 * requests are the warehouse's (TownWarehouse.tsx). A narrow (phone) town
 * has the same harbour right of its stacked buildings and civic row,
 * reached by panning or zooming (#1351).
 */
export const TownShipyard = memo(function TownShipyard({
  layout,
  renderer,
}: {
  layout: TownLayout;
  /** Brings a focused ship or sign into view. */
  renderer: { readonly current: TownRendererHandle | null };
}) {
  const state = useShipyard();
  const now = clock.now();
  const chosen = shipyardView(state, now);
  const lanes = townShipyardLanes(state, now);
  const office = townWarehouse(useTownWarehouseSources());
  // The drawn lanes (a "+N" lane included) and the sign sit vertically
  // centred on the harbour's side of Town, not from its top.
  const shown = townLanesShown(townHarbourLot(layout), lanes.length);
  const rest = lanes.slice(shown);
  const lot = townHarbourPlaced(
    townHarbourLot(layout),
    shown + (rest.length ? 1 : 0),
  );
  const pier = useTownShipyardPier({
    lot,
    drawn: lanes.slice(0, shown),
    rest,
    chosen,
    catalog: state.catalog,
    now,
    crates: (repo) =>
      office.status === "open"
        ? office.parcels.filter((parcel) => parcel.repo === repo).length
        : 0,
  });
  /** Keyboard focus on an off-screen ship or sign pans it into view. */
  const reveal: Reveal = (event) => {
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
    const own = target.closest<HTMLElement>("[data-at-x]");
    if (!own) return;
    const at = { x: Number(own.dataset.atX), y: Number(own.dataset.atY) };
    handle.camera.flyTo(at.x, at.y, handle.camera.z, 0.4);
    handle.invalidate("focus");
  };
  const signText = townHarbourSignText(lanes, chosen);
  const label = `Shipyard: ${signText}`;
  const signAt = { x: lot.streetEnd * T + 4, y: townHarbourSignRow(lot) * T };
  // The sign at its largest (its CSS: 260 px wide, two lines, scaled up to
  // 2.4 times), so a walked pier never shows it through Town's sea.
  const signCovered = pier.covers({
    x0: signAt.x,
    y0: signAt.y,
    x1: signAt.x + 260 * 2.4,
    y1: signAt.y + 2 * T * 2.4,
  });
  return (
    <>
      <div
        className="town-harbour"
        data-quiet={!lanes.length || undefined}
        role="group"
        aria-label="Shipyard"
        // A walked pier covers the lanes it grows over: they step aside.
        inert={pier.walking || undefined}
      >
        <button
          type="button"
          className="town-harbour-sign"
          data-help="town.shipyard"
          data-covered={signCovered || undefined}
          style={{ left: signAt.x, top: signAt.y }}
          data-at-x={signAt.x}
          data-at-y={signAt.y + 40}
          aria-label={label}
          onPointerDown={(event) => event.stopPropagation()}
          onFocus={reveal}
          onClick={(event) => {
            event.stopPropagation();
            pier.open?.();
          }}
        >
          <span className="town-harbour-sign-title" aria-hidden="true">
            SHIPYARD
          </span>
          <span className="town-harbour-sign-text" aria-hidden="true">
            {signText}
          </span>
        </button>
        {lanes.slice(0, shown).map((lane, index) => (
          <LaneView
            key={lane.repo}
            lot={lot}
            index={index}
            lane={lane}
            now={now}
            covered={pier.coversLane(index)}
            onWalk={pier.walk}
            onFocus={reveal}
          />
        ))}
        {rest.length ? (
          <MoreLanes
            lot={lot}
            index={shown}
            lanes={rest}
            covered={pier.coversLane(shown)}
            onWalk={pier.walk}
            onFocus={reveal}
          />
        ) : null}
      </div>
      {pier.window}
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

/** The waiting count on the slipway's board: "4", "200+", "?". */
function tallyOf(view: Extract<ShipyardView, { status: "open" }>) {
  const { count } = view.cargo;
  const match = /^(\d+\+?) waiting$/.exec(count);
  return match ? match[1]! : count === "unknown" ? "?" : null;
}

/** One project's shipping lane. */
function LaneView({
  lot,
  index,
  lane,
  now,
  covered,
  onWalk,
  onFocus,
}: {
  lot: TownHarbourLot;
  index: number;
  lane: Lane;
  now: number;
  /** Under a walked pier, which shows Town's sea: it steps aside. */
  covered: boolean;
  onWalk: Walk;
  onFocus: Reveal;
}) {
  const { repo, color, view } = lane;
  const { arriving } = useShipArrivals(view, TOWN_HARBOUR_BERTHS);
  const pier = townLanePierAt(lot, index);
  const sign = townLaneSignAt(lot, index);
  const open = view.status === "open" ? view : null;
  const ships = open ? open.ships.slice(0, TOWN_HARBOUR_BERTHS) : [];
  const tally = open ? tallyOf(open) : null;
  const hull = townBerthAt(lot, index, 0);
  const style = { "--lane": color } as CSSProperties;
  const words = shipyardSignText(view);
  const light = townLighthouseAt(lot, index);
  const walk = (card: string | null = null) => onWalk?.(repo, card);
  const walkWords = onWalk ? `. ${W.walkThePier}` : "";
  return (
    <div
      className="town-harbour-lane"
      role="group"
      aria-label={`Shipping lane ${repo}`}
      data-quiet={!open || undefined}
      data-stale={open?.stale || undefined}
      data-covered={covered || undefined}
      data-at-x={pier.x + pier.w / 2}
      data-at-y={pier.y}
      style={style}
    >
      <button
        type="button"
        className="town-harbour-board"
        style={{ left: sign.x, top: sign.y }}
        aria-label={`${repo}: ${words}${walkWords}`}
        title={repo}
        onPointerDown={(event) => event.stopPropagation()}
        onFocus={onFocus}
        onClick={(event) => {
          event.stopPropagation();
          walk();
        }}
      >
        <span
          className="town-harbour-flag"
          style={{ backgroundImage: urlOf(townFlagUrl(color, "flag")) }}
          aria-hidden="true"
        />
        <span className="town-harbour-board-name" aria-hidden="true">
          {shortName(repo)}
        </span>
      </button>
      <Pier pier={pier} />
      <span
        className="town-harbour-lighthouse"
        style={{
          left: light.x,
          top: light.y,
          backgroundImage: urlOf(townLighthouseUrl()),
        }}
      >
        <span
          className="town-harbour-lamp"
          data-tone={beaconOf(view)}
          style={{
            left: light.lamp.x - light.x,
            top: light.lamp.y - light.y,
          }}
          role="img"
          aria-label={`${repo} lighthouse: ${
            open ? open.main.words : shipyardBeaconWords("unknown")
          }`}
        />
      </span>
      {open && tally ? (
        <button
          type="button"
          className="town-harbour-hull"
          style={{
            left: hull.x,
            top: hull.y,
            backgroundImage: urlOf(townHullUrl(color)),
          }}
          aria-label={`Next release of ${repo}: ${open.cargo.count}${
            open.cargo.since ? ` ${open.cargo.since}` : ""
          }${walkWords}`}
          onPointerDown={(event) => event.stopPropagation()}
          onFocus={onFocus}
          onClick={(event) => {
            event.stopPropagation();
            walk("slipway");
          }}
        >
          <span className="town-harbour-tally" aria-hidden="true">
            {tally}
          </span>
        </button>
      ) : null}
      {ships.map((ship, berth) => (
        <Ship
          key={ship.release.id}
          ship={ship}
          at={townBerthAt(lot, index, berth + 1)}
          color={color}
          now={now}
          arriving={arriving.has(ship.release.id)}
          onOpen={onWalk ? () => walk(`ship:${ship.release.id}`) : null}
          onFocus={onFocus}
        />
      ))}
      <span className="town-harbour-announce" role="status">
        {ships
          .filter((ship) => arriving.has(ship.release.id))
          .map((ship) => `${repo} ${ship.release.tag} released.`)
          .join(" ")}
      </span>
    </div>
  );
}

const urlOf = (url: string) => (url ? `url("${url}")` : undefined);

/** A lane's pier, under its ships: planks, slipway, bollards and head. */
function Pier({ pier }: { pier: ReturnType<typeof townLanePierAt> }) {
  return (
    <span
      className="town-harbour-pier"
      style={{
        left: pier.x,
        top: pier.y - TOWN_PIER_ART.deck,
        width: pier.w,
        backgroundImage: urlOf(
          townPierUrl(pier.w, TOWN_PIER_SLIPWAY, TOWN_PIER_BOLLARDS),
        ),
      }}
      aria-hidden="true"
    />
  );
}

/** One release moored at its berth, walking its pier with its card open. */
function Ship({
  ship,
  at,
  color,
  now,
  arriving,
  onOpen,
  onFocus,
}: {
  ship: ShipyardShip;
  at: { x: number; y: number };
  color: string;
  now: number;
  arriving: boolean;
  onOpen: (() => void) | null;
  onFocus: Reveal;
}) {
  const flying = ship.running.some((instance) => instance.state === "fresh");
  const { release } = ship;
  return (
    <button
      type="button"
      className="town-harbour-ship"
      data-channel={release.channel}
      data-running={flying || undefined}
      data-arriving={arriving || undefined}
      style={{
        left: at.x,
        top: at.y,
        backgroundImage: urlOf(townShipUrl(release.channel, color)),
      }}
      aria-label={`${W.release} ${shipyardShipWords(ship, now)}. Open`}
      onPointerDown={(event) => event.stopPropagation()}
      onFocus={onFocus}
      onClick={(event) => {
        event.stopPropagation();
        onOpen?.();
      }}
    >
      {flying ? (
        <span
          className="town-harbour-pennant"
          style={{
            backgroundImage: urlOf(townFlagUrl("#5fbf5a", "pennant")),
          }}
          aria-hidden="true"
        />
      ) : null}
      <span className="town-harbour-tag" aria-hidden="true">
        {release.tag}
      </span>
    </button>
  );
}

/**
 * The last lane when there are more projects than lanes: a board with how
 * many more, listing each to walk its pier.
 */
function MoreLanes({
  lot,
  index,
  lanes,
  covered,
  onWalk,
  onFocus,
}: {
  lot: TownHarbourLot;
  index: number;
  lanes: readonly Lane[];
  /** Under a walked pier: it steps aside. */
  covered: boolean;
  onWalk: Walk;
  onFocus: Reveal;
}) {
  const [open, setOpen] = useState(false);
  const sign = townLaneSignAt(lot, index);
  const pier = townLanePierAt(lot, index);
  return (
    <div
      className="town-harbour-lane"
      data-more
      data-covered={covered || undefined}
      data-at-x={pier.x + pier.w / 2}
      data-at-y={pier.y}
    >
      <Pier pier={pier} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="town-harbour-board"
            data-more
            style={{ left: sign.x, top: sign.y }}
            aria-label={`${lanes.length} more projects. List them`}
            onPointerDown={(event) => event.stopPropagation()}
            onFocus={onFocus}
          >
            <span className="town-harbour-board-name" aria-hidden="true">
              +{lanes.length} more
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="town-harbour-popover"
          collisionPadding={8}
          aria-label="More projects"
        >
          <header className="town-harbour-popover-title">
            <span className="town-harbour-icon" aria-hidden="true" />
            <span>MORE PROJECTS</span>
          </header>
          <ul className="town-harbour-more">
            {lanes.map((lane) => (
              <li key={lane.repo}>
                <button
                  type="button"
                  style={{ "--lane": lane.color } as CSSProperties}
                  disabled={!onWalk}
                  aria-label={`${lane.repo}: ${shipyardSignText(lane.view)}. ${W.walkThePier}`}
                  onClick={() => {
                    setOpen(false);
                    onWalk?.(lane.repo);
                  }}
                >
                  <i data-tone={beaconOf(lane.view)} aria-hidden="true" />
                  <b>{lane.repo}</b>
                  <span>{shipyardSignText(lane.view)}</span>
                </button>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
