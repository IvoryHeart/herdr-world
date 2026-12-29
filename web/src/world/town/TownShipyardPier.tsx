import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { clock } from "../../clock";
import { useMediaQuery } from "../deskMediaQuery";
import {
  CargoStage,
  Link,
  MainStage,
  RunningStage,
  ShipRow,
  ShipyardRepoForm,
} from "../shipyard/ShipyardPipeline";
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
} from "../shipyard/shipyardModel";
import { shipyardStore } from "../shipyard/shipyardStore";
import { ShipyardUnresolved } from "../shipyard/ShipyardUnresolved";
import type { ShipyardCatalog } from "../../../../shared/shipyard";
import type { TownHarbourLot } from "./townHarbour";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townInPlaceUpper,
  type TownBox,
  type TownInPlaceLevel,
} from "./townInPlace";
import {
  TOWN_IN_PLACE_PHONE,
  TownInPlaceContext,
  useTownInPlace,
  type TownInPlaceControl,
  type TownInPlaceLabel,
  type TownInPlaceLayer,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import { TownIntegrationsWindow } from "./TownIntegrationsWindow";
import type { TownShipyardLane } from "./TownShipyard";
import {
  paintTownHarbourHut,
  paintTownPier,
  paintTownPierShip,
  TOWN_PIER_LAMPS,
  TOWN_PIER_PLANKS,
  TOWN_PIER_SHIP,
  TOWN_PIER_SHIPS,
  townPierArt,
  townPierBerth,
  townPierHits,
  townPierLabels,
  townPierStations,
  townShipyardHarbour,
  type TownPierPicture,
} from "./townShipyardPierArt";
import { TownPlacesContext } from "./useTownPlace";
import "./townShipyardPier.css";

/**
 * The harbour opened in place (#1594, change town-shipyard-pier): the
 * harbour's first level shows every lane's full board, the harbour master's
 * hut and "Another repository…"; walking a pier grows it upward over the sea
 * with its stations (the lighthouse, signal mast, slipway, crates, ships and
 * Worlds board), each a button opening its card.
 *
 * Every fact is the Shipyard projection's (shipyardStore.ts) or the
 * Warehouse's (townWarehouseModel.ts), and every word the Shipyard model's
 * (shipyardModel.ts), shared with Board's Releases tab: this file only lays
 * them out. The open level, the walked pier and the open card are this
 * browser's presentation (TownInPlaceLayer.tsx), never stored.
 */

const KEY = "shipyard";
/** How long a newly published release takes to sail in or launch. */
const ARRIVE_MS = 1_600;
const noSubscribe = () => () => {};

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
    latest:
      latest.repo === repo ? latest.ids : (new Set() as ReadonlySet<number>),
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
function Plate({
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

/** One ship in close-up, painted once per look. */
function PierShip({
  ship,
  colour,
  arriving,
  latest,
  from,
}: {
  ship: ShipyardShip;
  colour: string;
  arriving: boolean;
  latest: boolean;
  /** The slipway's offset from its berth, where a launched ship starts. */
  from: { x: number; y: number };
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const flying = ship.running.some((instance) => instance.state === "fresh");
  const kind = ship.release.channel === "stable" ? "stable" : "prerelease";
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.width = TOWN_PIER_SHIP.w * D;
    canvas.height = TOWN_PIER_SHIP.h * D;
    context.setTransform(D, 0, 0, D, 0, 0);
    paintTownPierShip(
      townPierArt(context, { x: 0, y: 0 }),
      kind,
      colour,
      flying,
    );
  }, [kind, colour, flying]);
  return (
    <span
      className="town-pier-ship"
      data-arriving={arriving || undefined}
      data-new={latest || undefined}
      data-running={flying || undefined}
      style={
        {
          "--from-x": `${from.x}px`,
          "--from-y": `${from.y}px`,
        } as CSSProperties
      }
    >
      <canvas ref={ref} aria-hidden="true" />
      <Plate at="below">{shipyardShipTag(ship)}</Plate>
    </span>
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
 * The harbour as a place that opens in place. Returns how Town's harbour
 * opens it (`open`: at the harbour; `walk`: on a repository's pier, with a
 * station's card), whether a pier is walked (Town's own harbour then steps
 * aside) and Town's Integrations window while the hut opens it.
 */
export function useTownShipyardPier({
  lot,
  drawn,
  rest,
  chosen,
  catalog,
  now,
  crates,
}: {
  /** The harbour placed for its drawn lanes (townHarbourPlaced). */
  lot: TownHarbourLot;
  /** The lanes drawn, in order. */
  drawn: readonly TownShipyardLane[];
  /** The lanes past the last drawn one, listed on the "+N" lane. */
  rest: readonly TownShipyardLane[];
  /** The chosen repository's pipeline, for the hut. */
  chosen: ShipyardView;
  /** The open projects, for the hut: those without a repository. */
  catalog: ShipyardCatalog | null;
  now: number;
  /** The Warehouse's open pull requests in `repo`. */
  crates: (repo: string) => number;
}) {
  const controller = useContext(TownInPlaceContext);
  const places = useContext(TownPlacesContext);
  const [connecting, setConnecting] = useState(false);
  const status = useSyncExternalStore(
    controller?.state.subscribe ?? noSubscribe,
    () => {
      const state = controller?.state;
      if (state?.shown?.key !== KEY) return "0\0";
      const level = state.open?.place.key === KEY ? state.open.level : 0;
      return `${level}\0${state.grown ?? ""}`;
    },
  );
  const [levelText, grown] = status.split("\0") as [string, string];
  const level = Number(levelText) as 0 | TownInPlaceLevel;
  const all = [...drawn, ...rest];
  const walk = [
    ...drawn.map((lane) => [lane.repo]),
    ...(rest.length ? [rest.map((lane) => lane.repo)] : []),
  ];
  // A phone frames the harbour without its boards' room and gives every
  // control a 44 px cell (townShipyardHarbour, townPierHits).
  const phone = useMediaQuery(TOWN_IN_PLACE_PHONE);
  const geometryKey = JSON.stringify([lot, walk, phone]);
  const harbour = useMemo(
    () => townShipyardHarbour(lot, walk, phone),
    // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
    [geometryKey],
  );
  const lane = grown ? all.find((entry) => entry.repo === grown) : undefined;
  const view = lane?.view.status === "open" ? lane.view : null;
  const { arriving, latest } = useShipArrivals(
    level === 2 ? view : null,
    TOWN_PIER_SHIPS,
  );

  // A walked pier whose lane went (a typed repository dropped) folds back.
  const gone = level === 2 && !!grown && !lane;
  useEffect(() => {
    if (gone) controller?.stepTo(1);
  }, [controller, gone]);

  const upper = townInPlaceUpper(harbour.shape, grown || null);
  const picture: TownPierPicture | null =
    view && lane
      ? {
          colour: lane.color,
          planks: Math.min(TOWN_PIER_PLANKS, view.cargo.pullRequests.length),
          crates: crates(view.repo),
          lamps: view.main.workflows
            .slice(0, TOWN_PIER_LAMPS)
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
  const pictureFacts = picture ? JSON.stringify(picture) : "";
  const { hut } = harbour;
  const layers = useMemo<TownInPlaceLayer[]>(() => {
    const list: TownInPlaceLayer[] = [
      {
        id: "hut",
        level: 1,
        box: hut,
        facts: "hut",
        paint: (context) => paintTownHarbourHut(context, hut),
      },
    ];
    if (upper && picture)
      list.push({
        id: "pier",
        level: 2,
        box: upper,
        facts: pictureFacts,
        paint: (context) => paintTownPier(context, upper, picture),
      });
    return list;
    // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by facts
  }, [
    hut.x0,
    hut.y0,
    upper?.x0,
    upper?.y0,
    upper?.x1,
    upper?.y1,
    pictureFacts,
  ]);

  const step = (repo: string) => controller?.stepTo(2, repo);
  const connect = chosen.status === "off" || chosen.status === "closed";
  const hutWords =
    chosen.status === "open"
      ? shipyardReadWords(chosen, now)
      : shipyardSignText(chosen);

  const unresolved = shipyardUnresolvedWords(catalog);
  const hutLabel = [`${W.harbourMaster}: ${hutWords}`, unresolved]
    .filter(Boolean)
    .join(". ");

  const level1 = (): TownInPlaceControl[] => {
    const controls: TownInPlaceControl[] = drawn.map((entry, index) => {
      const words = shipyardSignText(entry.view);
      const beacon =
        entry.view.status === "open" ? entry.view.main.beacon : "unknown";
      return {
        id: `board:${entry.repo}`,
        label: `${entry.repo}: ${words}. ${W.walkThePier}`,
        box: harbour.boards[index]!,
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
    const moreBoard = harbour.boards[drawn.length];
    if (rest.length && moreBoard) {
      controls.push({
        id: "more",
        label: `${rest.length} more projects. List them`,
        box: moreBoard,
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
      connect
        ? {
            id: "hut",
            label: hutLabel,
            box: hut,
            hit: harbour.hutHit,
            look: "hut",
            content: hutPlate,
            run: () => setConnecting(true),
          }
        : {
            id: "hut",
            label: hutLabel,
            box: hut,
            hit: harbour.hutHit,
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
      box: harbour.another,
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
              onDone={() => controller?.showCard(null)}
              onCancel={() => controller?.showCard(null)}
            />
          </div>
        ),
      },
    });
    return controls;
  };

  const level2 = (): TownInPlaceControl[] => {
    if (!view || !lane || !upper) return [];
    const at = townPierStations(upper, phone);
    // A phone's cells: 44 px targets that tile the pier (townPierHits).
    const hits = phone ? townPierHits(upper) : null;
    const waiting = shipyardWaitingLabel(view);
    const worlds = shipyardWorldsLabel(view.running);
    const count = crates(view.repo);
    const readWords = shipyardReadWords(view, now);
    const signText = shipyardSignText(view);
    const main: TownInPlaceControl["card"] = {
      title: W.mainChecks,
      body: (
        <Card view={view} now={now}>
          <MainStage view={view} />
        </Card>
      ),
    };
    const ships = view.ships.slice(0, TOWN_PIER_SHIPS);
    return [
      {
        id: "board",
        label: `${view.repo}: ${signText}. ${readWords}`,
        box: at.board,
        hit: hits?.board,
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
        box: at.checks,
        hit: hits?.checks,
        look: "board",
        content: <ChecksBoard view={view} />,
        card: main,
      },
      {
        id: "lighthouse",
        label: `${W.lighthouse}: ${shipyardMainLabel(view)}`,
        box: at.lighthouse,
        hit: hits?.lighthouse,
        look: "station",
        card: main,
      },
      {
        id: "mast",
        label: `${W.signalMast}: ${shipyardMastWords(view)}`,
        box: { ...at.mast, x0: at.mast.x0 - 4, y1: at.worlds.y0 },
        hit: hits?.mast,
        look: "station",
        card: main,
      },
      {
        id: "slipway",
        label: `${W.waitingToShip}: ${waiting.line}${
          waiting.note ? `. ${waiting.note}` : ""
        }`,
        box: at.slipway,
        hit: hits?.slipway,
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
        box: at.crates,
        hit: hits?.crates,
        look: "station",
        run: () => places?.open("warehouse"),
      },
      ...ships.map((ship, index): TownInPlaceControl => {
        const berth = townPierBerth(upper, index);
        const id = ship.release.id;
        return {
          id: `ship:${id}`,
          label: `${W.release} ${shipyardShipWords(ship, now)}`,
          box: berth,
          hit: hits?.ship(index),
          look: "ship",
          content: (
            <PierShip
              ship={ship}
              colour={lane.color}
              arriving={arriving.has(id)}
              latest={latest.has(id)}
              from={{
                x: at.slipway.x0 - berth.x0,
                y: at.slipway.y1 - berth.y1,
              }}
            />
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
        box: at.worlds,
        hit: hits?.worlds,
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

  const level2Labels = (): TownInPlaceLabel[] => {
    if (!view || !upper) return [];
    const at = townPierStations(upper, phone);
    const points = townPierLabels(upper);
    const waiting = shipyardWaitingLabel(view);
    const worlds = shipyardWorldsLabel(view.running);
    const count = crates(view.repo);
    const fresh = view.ships
      .slice(0, TOWN_PIER_SHIPS)
      .filter((ship) => arriving.has(ship.release.id));
    return [
      {
        id: "lamp",
        box: at.lamp,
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
        box: points.slipway,
        content: (
          <Plate at="above">
            <Lines text={waiting.line} note={waiting.note} />
          </Plate>
        ),
      },
      {
        id: "crates",
        box: points.crates,
        content: (
          <Plate at="below">
            <b>{shipyardCratesWords(count)}</b>
            <small>{W.inTheWarehouse}</small>
          </Plate>
        ),
      },
      {
        id: "worlds",
        box: points.worlds,
        content: (
          <Plate at="below-right">
            <Lines text={worlds.line} note={worlds.ports || null} />
          </Plate>
        ),
      },
      {
        id: "announce",
        box: points.head,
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

  const level1Labels = (): TownInPlaceLabel[] => [
    {
      id: "intro",
      box: harbour.intro,
      content: (
        <span className="town-pier-intro">
          <Plate at="above">{W.harbourIntro}</Plate>
        </span>
      ),
    },
  ];

  const place: TownInPlacePlace = {
    key: KEY,
    name: "Shipyard",
    shape: harbour.shape,
    layers,
    controls: (at) => (at === 2 ? level2() : level1()),
    labels: (at) => (at === 2 ? level2Labels() : level1Labels()),
    steps: (at, target) =>
      at === 2 && target ? [{ label: target, level: 2 }] : [],
  };
  const enter = useTownInPlace(place);
  /**
   * Whether the walked pier covers `box` (world pixels): its sea is Town's
   * own, so what it grows over steps aside while it is walked.
   */
  const covers = (box: TownBox) =>
    level === 2 &&
    !!upper &&
    box.x0 < upper.x1 &&
    box.x1 > upper.x0 &&
    box.y0 < upper.y1 &&
    box.y1 > upper.y0;
  return {
    open: enter ? () => enter({ from: "sign" }) : null,
    walk: enter
      ? (repo: string, card: string | null = null) =>
          enter({ from: "building", level: 2, target: repo, card })
      : null,
    walking: level === 2,
    covers,
    /** Whether the walked pier covers drawn lane `index` ("+N" included). */
    coversLane: (index: number) => {
      const box = harbour.lanes[index];
      return !!box && covers(box);
    },
    window: connecting ? (
      <TownIntegrationsWindow onClose={() => setConnecting(false)} />
    ) : null,
  };
}

/** @internal The ship's launch from the slipway, for tests. */
export const TOWN_PIER_ARRIVE_MS = ARRIVE_MS;
