import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { clock } from "../../../clock";
import { type TownWarehouse, warehouseRepoCrates } from "../warehouse/model";
import {
  CargoStage,
  Link,
  MainStage,
  RunningStage,
  ShipRow,
  ShipyardRepoForm,
} from "../../shipyard/ShipyardPipeline";
import type { ShipyardLane } from "../../shipyard/shipyardLanes";
import {
  SHIPYARD_WORDS as W,
  shipyardChecks,
  shipyardChecksLine,
  shipyardCratesWords,
  shipyardMainLabel,
  shipyardMastWords,
  shipyardMoreWords,
  shipyardReadWords,
  shipyardShipTag,
  shipyardShipWords,
  shipyardSignText,
  shipyardUnresolvedWords,
  shipyardWaitingLabel,
  shipyardWorldsLabel,
  workflowWords,
  type ShipyardShip,
  type ShipyardView,
} from "../../shipyard/shipyardModel";
import { shipyardStore } from "../../shipyard/shipyardStore";
import { ShipyardUnresolved } from "../../shipyard/ShipyardUnresolved";
import type { ShipyardCatalog } from "../../../../../shared/shipyard";
import type {
  InPlaceControl,
  InPlaceDriver,
  TownInPlaceLevel,
  TownInPlaceStep,
} from "../../spatial/inPlace";
import "./shipyardInPlace.css";

/**
 * The harbour opened in place (#1594, change town-shipyard-pier), the one
 * model Town and the World view share (world-view design D6): the first
 * level shows every lane's full board, the harbour master's hut and
 * "Another repository…"; walking a pier opens its second level, its
 * stations (the lighthouse, signal mast, slipway, crates, ships and Worlds
 * board), each a button opening its card.
 *
 * Every control and label names its spot; each view places the spots on
 * its own drawing (Town's townShipyardPierArt.ts, the World view's
 * islesShipyard.ts). Every fact is the Shipyard projection's
 * (shipyardStore.ts) or the Warehouse's (places/warehouse/model.ts), and
 * every word the Shipyard model's (shipyardModel.ts), shared with Board's
 * Releases tab: this file only lays them out. The open level, the walked
 * pier and the open card are this browser's presentation, never stored.
 */

export const SHIPYARD_KEY = "shipyard";
/** How long a newly published release takes to sail in or launch. */
export const SHIPYARD_ARRIVE_MS = 1_600;
const ARRIVE_MS = SHIPYARD_ARRIVE_MS;
const noSubscribe = () => () => {};
/** No release: one set, so a description that reads it holds. */
const NONE: ReadonlySet<number> = new Set();

/** A walked pier's stations. */
export type ShipyardStation =
  "board" | "checks" | "lighthouse" | "mast" | "slipway" | "crates" | "worlds";

/** Where a control or label stands; each view places it. */
export type ShipyardSpot =
  /** A drawn lane's board at the first level. */
  | { at: "lane"; index: number }
  | { at: "more" | "hut" | "another" | "intro" | "lamp" }
  | { at: "station"; name: ShipyardStation }
  /** A ship at its berth, newest first. */
  | { at: "ship"; index: number }
  /** A walked pier's words beside its slipway, crates, Worlds or head. */
  | { at: "note"; name: "slipway" | "crates" | "worlds" | "head" };

export type ShipyardControl = InPlaceControl & { spot: ShipyardSpot };
export type ShipyardLabel = {
  id: string;
  look?: string;
  content: ReactNode;
  spot: ShipyardSpot;
};

/** What a walked pier's art shows: its view's facts, as many as it holds. */
export type ShipyardPierArt = {
  colour: string;
  planks: number;
  crates: number;
  lamps: string[];
  worlds: { fresh: number; stale: number };
  stale: boolean;
};

export type ShipyardInPlace = {
  name: string;
  controls(level: TownInPlaceLevel): ShipyardControl[];
  labels(level: TownInPlaceLevel): ShipyardLabel[];
  steps(level: TownInPlaceLevel, target: string | null): TownInPlaceStep[];
};

/**
 * Releases that appeared since the last read of the same repository: they
 * sail in (`arriving`, for ARRIVE_MS) and, until the repository changes,
 * stay the latest (`latest`, the still highlight under reduced motion). The
 * first read, a change of repository and a closed pier (`view` null) sail
 * nothing in.
 */
export function useShipArrivals(view: ShipyardView | null, berths: number) {
  const seen = useRef<{ repo: string; ids: Set<number> } | null>(null);
  const timers = useRef(new Set<number>());
  const [arriving, setArriving] = useState<ReadonlySet<number>>(new Set());
  const [latest, setLatest] = useState<{
    repo: string | null;
    ids: ReadonlySet<number>;
  }>({ repo: null, ids: new Set() });
  const repo = view?.status === "open" ? view.repo : null;
  const key =
    view?.status === "open"
      ? view.ships
          .slice(0, berths)
          .map((ship) => ship.release.id)
          .join(",")
      : "";
  useEffect(() => {
    if (!repo) {
      seen.current = null;
      return;
    }
    const ids = key ? key.split(",").map(Number) : [];
    const prev = seen.current;
    seen.current = { repo, ids: new Set(ids) };
    if (!prev || prev.repo !== repo) return;
    const fresh = ids.filter((id) => !prev.ids.has(id));
    if (!fresh.length) return;
    setLatest((last) => ({
      repo,
      ids: new Set([...(last.repo === repo ? last.ids : []), ...fresh]),
    }));
    setArriving((set) => new Set([...set, ...fresh]));
    const timer = clock.setTimeout(() => {
      timers.current.delete(timer);
      setArriving((set) => {
        const next = new Set(set);
        for (const id of fresh) next.delete(id);
        return next;
      });
    }, ARRIVE_MS);
    timers.current.add(timer);
  }, [repo, key]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clock.clearTimeout(timer);
    };
  }, []);
  return {
    arriving,
    latest: latest.repo === repo ? latest.ids : NONE,
  };
}

/** "main passing · head 3f9c2ab": the first part bold, the rest smaller. */
function Lines({ text, note }: { text: string; note?: string | null }) {
  const [first, ...rest] = text.split(" · ");
  const more = [rest.join(" · "), note].filter(Boolean).join(" · ");
  return (
    <>
      <b>{first}</b>
      {more ? <small>{more}</small> : null}
    </>
  );
}

/** Text over the art, kept at a readable size at every zoom (--iz). */
export function Plate({
  at,
  children,
  tone,
}: {
  /** Where it stands from its anchor; `fill`: it fills its box. */
  at: "above" | "above-right" | "below" | "below-right" | "fill";
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span
      className="town-pier-in"
      data-at={at}
      data-tone={tone}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

/** Refresh `repo` now: it becomes the chosen repository first. */
function readAgain(repo: string) {
  if (shipyardStore.state().repo !== repo) void shipyardStore.choose(repo);
  void shipyardStore.read(true);
}

function ReadAgain({ view, repo }: { view: ShipyardView; repo: string }) {
  const refreshing = view.status === "open" && view.refreshing;
  return (
    <button
      type="button"
      className="shipyard-refresh town-pier-read"
      disabled={refreshing}
      onClick={() => readAgain(repo)}
    >
      {refreshing ? W.reading : W.readAgain}
    </button>
  );
}

/** A card's body in the Releases tab's styles, out of date when stale. */
function Card({
  view,
  now,
  children,
}: {
  view: ShipyardView;
  now: number;
  children: ReactNode;
}) {
  return (
    <div className="shipyard town-pier-card">
      {view.status === "open" && view.stale ? (
        <p className="shipyard-stale">{shipyardReadWords(view, now)}</p>
      ) : null}
      {children}
    </div>
  );
}

/** Checks the board lists; the rest are its card's (`+N more`). */
const CHECKS_SHOWN = 6;

/**
 * Main's checks on a walked pier: what they come to, then every run with
 * its state in words, failing ones first and marked, as many as fit.
 */
function ChecksBoard({
  view,
}: {
  view: Extract<ShipyardView, { status: "open" }>;
}) {
  const checks = shipyardChecks(view);
  const more = checks.length - CHECKS_SHOWN;
  return (
    <span
      className="town-pier-board town-pier-checks"
      data-stale={view.stale || undefined}
    >
      <Plate at="fill" tone={view.stale ? "unknown" : view.main.beacon}>
        <b>
          <i aria-hidden="true" />
          {W.mainChecks}
        </b>
        <small>{shipyardChecksLine(view)}</small>
        {checks.length ? (
          <span className="town-pier-runs">
            {checks.slice(0, CHECKS_SHOWN).map(({ run, tone, words }) => (
              <span key={run.id} className="town-pier-run" data-tone={tone}>
                <i aria-hidden="true" />
                <span>{run.name}</span>
                <b>{words}</b>
              </span>
            ))}
          </span>
        ) : (
          <small>{W.noRuns}</small>
        )}
        {more > 0 ? <em>{shipyardMoreWords(more)}</em> : null}
      </Plate>
    </span>
  );
}

/**
 * The harbour's shared model. `driver` is the view's open place (null
 * outside a spatial view). Returns the place, the open level and walked
 * pier, the walked lane and its view, and the walked pier's art.
 */
export function useShipyardInPlace({
  driver,
  drawn,
  rest,
  chosen,
  catalog,
  now,
  warehouse,
  hold,
  connect,
  openWarehouse,
  ship: shipContent,
}: {
  driver: InPlaceDriver | null;
  /** The lanes drawn, in order. */
  drawn: readonly ShipyardLane[];
  /** The lanes past the last drawn one, listed on the "+N" board. */
  rest: readonly ShipyardLane[];
  /** The chosen repository's pipeline, for the hut. */
  chosen: ShipyardView;
  /** The open projects, for the hut: those without a repository. */
  catalog: ShipyardCatalog | null;
  now: number;
  /** The Warehouse: its crates for the walked pier's repository. */
  warehouse: TownWarehouse;
  /** How much a walked pier shows: ships at its berths, planks, lamps. */
  hold: { ships: number; planks: number; lamps: number };
  /** The hut while GitHub is off or signed out: opens Integrations. */
  connect: () => void;
  /** The crates station: the Warehouse. */
  openWarehouse: () => void;
  /** A ship's own drawing over its berth; its tag by default. */
  ship?: (
    ship: ShipyardShip,
    at: { index: number; colour: string; arriving: boolean; latest: boolean },
  ) => ReactNode;
}) {
  const status = useSyncExternalStore(
    driver?.state.subscribe ?? noSubscribe,
    () => {
      const state = driver?.state;
      if (state?.shown?.key !== SHIPYARD_KEY) return "0\0";
      const level =
        state.open?.place.key === SHIPYARD_KEY ? state.open.level : 0;
      return `${level}\0${state.grown ?? ""}`;
    },
  );
  const [levelText, grown] = status.split("\0") as [string, string];
  const level = Number(levelText) as 0 | TownInPlaceLevel;
  const all = [...drawn, ...rest];
  const lane = grown ? all.find((entry) => entry.repo === grown) : undefined;
  const view = lane?.view.status === "open" ? lane.view : null;
  const { arriving, latest } = useShipArrivals(
    level === 2 ? view : null,
    hold.ships,
  );

  // A walked pier whose lane went (a typed repository dropped) folds back.
  const gone = level === 2 && !!grown && !lane;
  useEffect(() => {
    if (gone) driver?.stepTo(1);
  }, [driver, gone]);

  // The callbacks are read when pressed: a new one each render changes nothing.
  const calls = useRef({ connect, openWarehouse, shipContent });
  calls.current = { connect, openWarehouse, shipContent };

  const fresh: ShipyardPierArt | null =
    view && lane
      ? {
          colour: lane.color,
          planks: Math.min(hold.planks, view.cargo.pullRequests.length),
          crates: warehouseRepoCrates(warehouse, view.repo),
          lamps: view.main.workflows
            .slice(0, hold.lamps)
            .map((run) => (view.stale ? "unknown" : workflowWords(run).tone)),
          worlds: {
            fresh: view.running.filter((world) => world.state === "fresh")
              .length,
            stale: view.running.filter((world) => world.state !== "fresh")
              .length,
          },
          stale: view.stale,
        }
      : null;
  const artKey = JSON.stringify(fresh);
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
  const art = useMemo(() => fresh, [artKey]);

  const step = (repo: string) => driver?.stepTo(2, repo);
  const off = chosen.status === "off" || chosen.status === "closed";
  const hutWords =
    chosen.status === "open"
      ? shipyardReadWords(chosen, now)
      : shipyardSignText(chosen);

  const unresolved = shipyardUnresolvedWords(catalog);
  const hutLabel = [`${W.harbourMaster}: ${hutWords}`, unresolved]
    .filter(Boolean)
    .join(". ");

  const level1 = (): ShipyardControl[] => {
    const controls: ShipyardControl[] = drawn.map((entry, index) => {
      const words = shipyardSignText(entry.view);
      const beacon =
        entry.view.status === "open" ? entry.view.main.beacon : "unknown";
      return {
        id: `board:${entry.repo}`,
        label: `${entry.repo}: ${words}. ${W.walkThePier}`,
        spot: { at: "lane", index },
        look: "board",
        content: (
          <span
            className="town-pier-board"
            data-stale={
              (entry.view.status === "open" && entry.view.stale) || undefined
            }
            style={{ "--lane": entry.color } as CSSProperties}
          >
            <Plate at="fill" tone={beacon}>
              <b>
                <i aria-hidden="true" />
                {entry.repo}
              </b>
              <small>{words}</small>
              <em>{W.walkThePier}</em>
            </Plate>
          </span>
        ),
        up: { target: entry.repo },
      };
    });
    if (rest.length) {
      controls.push({
        id: "more",
        label: `${rest.length} more projects. List them`,
        spot: { at: "more" },
        look: "board",
        content: (
          <span className="town-pier-board">
            <Plate at="fill">
              <b>+{rest.length} more</b>
            </Plate>
          </span>
        ),
        card: {
          title: "More projects",
          body: (
            <ul className="town-harbour-more">
              {rest.map((entry) => (
                <li key={entry.repo}>
                  <button
                    type="button"
                    style={{ "--lane": entry.color } as CSSProperties}
                    aria-label={`${entry.repo}: ${shipyardSignText(entry.view)}. ${W.walkThePier}`}
                    onClick={() => step(entry.repo)}
                  >
                    <i
                      data-tone={
                        entry.view.status === "open"
                          ? entry.view.main.beacon
                          : "unknown"
                      }
                      aria-hidden="true"
                    />
                    <b>{entry.repo}</b>
                    <span>{shipyardSignText(entry.view)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ),
        },
      });
    }
    const hutPlate = (
      <Plate at="below">
        <b className={unresolved ? "town-pier-unresolved" : undefined}>
          {W.harbourMaster}
        </b>
        {hutWords ? <small>{hutWords}</small> : null}
      </Plate>
    );
    controls.push(
      off
        ? {
            id: "hut",
            label: hutLabel,
            spot: { at: "hut" },
            look: "hut",
            content: hutPlate,
            run: () => calls.current.connect(),
          }
        : {
            id: "hut",
            label: hutLabel,
            spot: { at: "hut" },
            look: "hut",
            content: hutPlate,
            card: {
              title: W.harbourMaster,
              body: (
                <Card view={chosen} now={now}>
                  <p className="shipyard-meta">{hutWords}</p>
                  {chosen.status === "open" ? (
                    <ReadAgain view={chosen} repo={chosen.repo} />
                  ) : null}
                  {catalog ? <ShipyardUnresolved catalog={catalog} /> : null}
                </Card>
              ),
            },
          },
    );
    controls.push({
      id: "another",
      label: W.anotherRepository,
      spot: { at: "another" },
      look: "another",
      content: (
        <Plate at="fill">
          <b>{W.anotherRepository}</b>
        </Plate>
      ),
      card: {
        title: W.anotherRepository,
        body: (
          <div className="shipyard town-pier-card">
            <ShipyardRepoForm
              onDone={() => driver?.showCard(null)}
              onCancel={() => driver?.showCard(null)}
            />
          </div>
        ),
      },
    });
    return controls;
  };

  const level2 = (): ShipyardControl[] => {
    if (!view || !lane) return [];
    const waiting = shipyardWaitingLabel(view);
    const worlds = shipyardWorldsLabel(view.running);
    const count = warehouseRepoCrates(warehouse, view.repo);
    const readWords = shipyardReadWords(view, now);
    const signText = shipyardSignText(view);
    const main: ShipyardControl["card"] = {
      title: W.mainChecks,
      body: (
        <Card view={view} now={now}>
          <MainStage view={view} />
        </Card>
      ),
    };
    const ships = view.ships.slice(0, hold.ships);
    return [
      {
        id: "board",
        label: `${view.repo}: ${signText}. ${readWords}`,
        spot: { at: "station", name: "board" },
        look: "board",
        content: (
          <span
            className="town-pier-board"
            data-stale={view.stale || undefined}
            style={{ "--lane": lane.color } as CSSProperties}
          >
            <Plate at="fill" tone={view.main.beacon}>
              <b>
                <i aria-hidden="true" />
                {view.repo}
              </b>
              <small>{readWords}</small>
            </Plate>
          </span>
        ),
        card: {
          title: view.repo,
          body: (
            <Card view={view} now={now}>
              <p className="shipyard-lead">{signText}</p>
              {view.stale ? null : <p className="shipyard-meta">{readWords}</p>}
              <ReadAgain view={view} repo={view.repo} />
            </Card>
          ),
        },
      },
      {
        id: "checks",
        label: `${W.mainChecks}: ${shipyardMainLabel(view)}. ${shipyardMastWords(view)}`,
        spot: { at: "station", name: "checks" },
        look: "board",
        content: <ChecksBoard view={view} />,
        card: main,
      },
      {
        id: "lighthouse",
        label: `${W.lighthouse}: ${shipyardMainLabel(view)}`,
        spot: { at: "station", name: "lighthouse" },
        look: "station",
        card: main,
      },
      {
        id: "mast",
        label: `${W.signalMast}: ${shipyardMastWords(view)}`,
        spot: { at: "station", name: "mast" },
        look: "station",
        card: main,
      },
      {
        id: "slipway",
        label: `${W.waitingToShip}: ${waiting.line}${
          waiting.note ? `. ${waiting.note}` : ""
        }`,
        spot: { at: "station", name: "slipway" },
        look: "station",
        card: {
          title: W.waitingToShip,
          body: (
            <Card view={view} now={now}>
              <CargoStage view={view} />
            </Card>
          ),
        },
      },
      {
        id: "crates",
        label: `${shipyardCratesWords(count)} ${W.inTheWarehouse}. ${W.openWarehouse}`,
        spot: { at: "station", name: "crates" },
        look: "station",
        run: () => calls.current.openWarehouse(),
      },
      ...ships.map((ship, index): ShipyardControl => {
        const id = ship.release.id;
        return {
          id: `ship:${id}`,
          label: `${W.release} ${shipyardShipWords(ship, now)}`,
          spot: { at: "ship", index },
          look: "ship",
          content: calls.current.shipContent ? (
            calls.current.shipContent(ship, {
              index,
              colour: lane.color,
              arriving: arriving.has(id),
              latest: latest.has(id),
            })
          ) : (
            <Plate at="below">{shipyardShipTag(ship)}</Plate>
          ),
          card: {
            title: `${W.release} ${ship.release.tag}`,
            body: (
              <Card view={view} now={now}>
                <ul className="shipyard-ships">
                  <ShipRow ship={ship} now={now} />
                </ul>
                {ship.running.length ? (
                  <RunningStage running={ship.running} note={null} />
                ) : null}
                <div className="shipyard-links">
                  <Link href={ship.release.url}>{W.releaseNotes}</Link>
                  {ship.baseline && view.cargo.compareUrl ? (
                    <Link href={view.cargo.compareUrl}>{W.compare}</Link>
                  ) : null}
                </div>
              </Card>
            ),
          },
        };
      }),
      {
        id: "worlds",
        label: `${W.runningWorlds}: ${worlds.line}${
          worlds.ports ? ` · ${worlds.ports}` : ""
        }`,
        spot: { at: "station", name: "worlds" },
        look: "station",
        card: {
          title: W.runningWorlds,
          body: (
            <Card view={view} now={now}>
              <RunningStage running={view.running} note={view.runningNote} />
              {view.running.length ? null : (
                <p className="shipyard-note">{W.noWorlds}</p>
              )}
            </Card>
          ),
        },
      },
    ];
  };

  const level2Labels = (): ShipyardLabel[] => {
    if (!view) return [];
    const waiting = shipyardWaitingLabel(view);
    const worlds = shipyardWorldsLabel(view.running);
    const count = warehouseRepoCrates(warehouse, view.repo);
    const fresh = view.ships
      .slice(0, hold.ships)
      .filter((ship) => arriving.has(ship.release.id));
    return [
      {
        id: "lamp",
        spot: { at: "lamp" },
        look: "lamp",
        content: (
          <span
            className="town-pier-lamp"
            data-tone={view.stale ? "unknown" : view.main.beacon}
            aria-hidden="true"
          />
        ),
      },
      {
        id: "slipway",
        spot: { at: "note", name: "slipway" },
        content: (
          <Plate at="above">
            <Lines text={waiting.line} note={waiting.note} />
          </Plate>
        ),
      },
      {
        id: "crates",
        spot: { at: "note", name: "crates" },
        content: (
          <Plate at="below">
            <b>{shipyardCratesWords(count)}</b>
            <small>{W.inTheWarehouse}</small>
          </Plate>
        ),
      },
      {
        id: "worlds",
        spot: { at: "note", name: "worlds" },
        content: (
          <Plate at="below-right">
            <Lines text={worlds.line} note={worlds.ports || null} />
          </Plate>
        ),
      },
      {
        id: "announce",
        spot: { at: "note", name: "head" },
        content: (
          <span className="town-pier-announce" role="status">
            {fresh
              .map((ship) => `${view.repo} ${ship.release.tag} released.`)
              .join(" ")}
          </span>
        ),
      },
    ];
  };

  const level1Labels = (): ShipyardLabel[] => [
    {
      id: "intro",
      spot: { at: "intro" },
      content: (
        <span className="town-pier-intro">
          <Plate at="above">{W.harbourIntro}</Plate>
        </span>
      ),
    },
  ];

  // One description while its facts hold: a view that redraws on a new one
  // (the World view) never loops.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the closures read these
  const place = useMemo<ShipyardInPlace>(
    () => ({
      name: "Shipyard",
      controls: (at) => (at === 2 ? level2() : level1()),
      labels: (at) => (at === 2 ? level2Labels() : level1Labels()),
      steps: (at, target) =>
        at === 2 && target ? [{ label: target, level: 2 }] : [],
    }),
    [
      drawn,
      rest,
      chosen,
      now,
      warehouse,
      hold.ships,
      level,
      grown,
      view,
      lane,
      arriving,
      latest,
    ],
  );
  return { place, level, grown: grown || null, lane, view, art };
}
