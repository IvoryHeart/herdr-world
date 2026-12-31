import "./islesCivicInside.css";
import { harnessColour } from "../../../../shared/harnessLabels";
import type { MemoryCatalog } from "../../../../shared/memory";
import type { TownInPlaceLevel, TownInPlaceStep } from "../spatial/inPlace";
import type { TownLook } from "../spatial/look";
import {
  entriesBySource,
  type HallCase,
  type HallReader,
  hallCounts,
  hallReads,
  LIBRARY_KINDS,
  type LibraryKind,
  librarySourceName,
} from "../places/library/model";
import { libraryCampus, LIBRARY_SHELVES, zoneOf } from "../spatial/civicCampus";
import type { RoomOpening } from "../spatial/makeRoom";
import { ISLES_CAMPUS_WALL, islesCampusPlates } from "./islesCampus";
import { islesDrawLibrary, islesLibraryBenches } from "./islesLibraryCampus";
import type {
  IslesCampusPlace,
  IslesInPlaceControl,
  IslesInPlaceLabel,
} from "./islesPlaceController";

/**
 * The Library opened in place in the World view (world-view design D6, D7),
 * on one floor (spatial/civicCampus.ts `libraryCampus`, drawn by
 * islesLibraryCampus.ts), from the catalog the service derived for the
 * chosen host and Town's reading-hall model (places/library/model.ts): at
 * the gate the reading garden with its readers on benches by project, each
 * with a book in its harness's colour, and what agents made; behind them a
 * wing per case (Yours, the projects and the subagents'), a shelf a source.
 * Nothing here counts a file a reader's reading list doesn't give.
 */

/** Readers seated before the rest go to "+N more". */
const SEATED = 12;
/** Wings: Yours, six projects and the subagents'. */
const WINGS = 8;

const KIND: Record<
  LibraryKind,
  { short: string; colour: string; books: readonly string[] }
> = {
  instructions: {
    short: "Instr",
    colour: "#b8473b",
    books: ["#c0392b", "#a8432f", "#d0574a"],
  },
  rules: {
    short: "Rules",
    colour: "#3d6fb0",
    books: ["#3d6fb0", "#2f5d9a", "#5584c4"],
  },
  memory: {
    short: "Memory",
    colour: "#3f8a4f",
    books: ["#3f8a4f", "#d9a03a", "#7a5bd6", "#2f8f8a", "#c0703a"],
  },
};
/** A wing's colour over its back wall. */
const WING_COLOURS = [
  "#5fae8a",
  "#8a7bc8",
  "#d98a5a",
  "#5a93c8",
  "#c9b04a",
  "#a06fb0",
];
/** A reader in the garden: who, its look and its book's colour. */
type IslesLibrarySeat = {
  reader: HallReader;
  look: TownLook;
};

/** What the Library shows on its chosen host. */
export type IslesLibraryFacts = {
  host: string;
  catalog: MemoryCatalog | null;
  /** Readers in seat order (hallReaders), with their looks. */
  seats: readonly IslesLibrarySeat[];
  /** The cases (hallCases), Yours first, the subagents' last. */
  cases: readonly HallCase[];
  past: number;
  made: number;
  /** The newest things agents made here, for the bar's card. */
  madeList?: readonly { id: string; title: string; kind: string }[];
  /** Why the shelves are empty, if they are ("Reading…", an error). */
  note: string | null;
};

const bookColour = (kind: LibraryKind, n: number) =>
  KIND[kind].books[n % KIND[kind].books.length]!;

/** A case's books: its sources' files, each with its source's kind. */
function caseBooks(facts: IslesLibraryFacts, one: HallCase) {
  if (!facts.catalog) return [];
  const by = entriesBySource(facts.catalog);
  return one.sources.flatMap((source) =>
    (by.get(source.id) ?? []).map((entry) => ({ entry, source })),
  );
}

/** Readers on a case's projects: all of them for Yours. */
function caseReaders(facts: IslesLibraryFacts, one: HallCase) {
  if (!one.id.startsWith("project:")) return facts.seats.length;
  const id = one.id.slice("project:".length);
  return facts.seats.filter((seat) => seat.reader.projectId === id).length;
}

/** The wings' cases: Yours, the projects and the subagents'. */
const wingsOf = (facts: IslesLibraryFacts) => facts.cases.slice(0, WINGS);

const wingColour = (one: HallCase, i: number) =>
  one.id === "yours"
    ? "#d8a94c"
    : one.id === "agents"
      ? "#8fae5a"
      : WING_COLOURS[(i - 1) % WING_COLOURS.length]!;

/** The readers with a place in the garden, and how many more there are. */
function seatedOf(facts: IslesLibraryFacts) {
  const seated =
    facts.seats.length > SEATED
      ? facts.seats.slice(0, SEATED - 1)
      : facts.seats;
  return { seated, more: facts.seats.length - seated.length };
}

/** A reader's chips: its counts by kind, or "–" where its harness has no shelf. */
function Chips({ counts }: { counts: Record<LibraryKind, number | null> }) {
  return (
    <span className="isles-library-chips">
      {LIBRARY_KINDS.map((kind) => (
        <span key={kind} className="isles-library-chip" data-kind={kind}>
          {KIND[kind].short} {counts[kind] ?? "–"}
        </span>
      ))}
    </span>
  );
}

/** A reader's card: what it reads, by kind, as its reading list gives it. */
function ReaderCard({
  catalog,
  reader,
}: {
  catalog: MemoryCatalog;
  reader: HallReader;
}) {
  return (
    <div className="isles-library-card">
      <p className="isles-library-card-sub">
        {reader.harness} · {reader.project}
      </p>
      <Chips counts={hallCounts(catalog, reader)} />
      {LIBRARY_KINDS.map((kind) => {
        const items = hallReads(catalog, reader, kind);
        if (!items.length) return null;
        return (
          <section key={kind}>
            <h4 data-kind={kind}>{KIND[kind].short}</h4>
            <ul>
              {items.map((item) => (
                <li key={item.entry.id} data-counted={item.counted}>
                  {item.entry.path}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The Library opened in place from `building` (islesCampusBase). */
export function islesLibraryPlace(
  facts: IslesLibraryFacts,
  building: Pick<RoomOpening, "key" | "island" | "base">,
  phone: boolean,
  slot?: IslesCampusPlace["slot"],
): IslesCampusPlace {
  const { catalog } = facts;
  const wings = wingsOf(facts);
  const { seated, more } = seatedOf(facts);
  const plan = libraryCampus(
    wings.map((one) => `wing:${one.id}`),
    seated.length + (more ? 1 : 0),
    phone,
  );
  const { opening, plate } = islesCampusPlates(building, plan);
  const garden = zoneOf(plan, "garden");
  const made = zoneOf(plan, "made");
  const by = catalog ? entriesBySource(catalog) : null;

  // A name over each back wall, a plate before each bench: its project.
  const names: IslesInPlaceLabel[] = wings.map((one) => {
    const wing = zoneOf(plan, `wing:${one.id}`);
    return {
      id: `case:${one.id}`,
      look: "library-sign",
      rect: plate(
        wing.x,
        ISLES_CAMPUS_WALL + 0.2,
        wing.z - wing.d / 2,
        wing.w - 0.1,
        phone ? 0.8 : 0.62,
      ),
      content: (
        <span title={one.sub}>
          <b>{one.title}</b>
          <small>
            {plural(caseBooks(facts, one).length, "file")} · read by{" "}
            {caseReaders(facts, one)}
          </small>
        </span>
      ),
    };
  });
  const firstLabels: IslesInPlaceLabel[] = [
    ...names,
    ...islesLibraryBenches(
      plan.seats,
      seated.map((seat) => seat.reader.project),
    ).map(({ bench, x, z }) => ({
      id: `bench:${bench}:${x}:${z}`,
      look: "library-plate",
      rect: plate(x, 0.02, z + 0.62, 1.6, 0.26),
      content: <span>{bench}</span>,
    })),
    ...(facts.note
      ? [
          {
            id: "note",
            look: "library-note",
            rect: plate(garden.x, 0.3, garden.z + 0.4, 5, 0.5),
            content: <span>{facts.note}</span>,
          },
        ]
      : []),
  ];
  const spare = plan.seats[seated.length];
  if (more && spare)
    firstLabels.push({
      id: "more",
      look: "library-plate",
      rect: plate(spare.x, 0.6, spare.z, 1.2, 0.26),
      content: <span>+{more} more</span>,
    });

  const madeList = facts.madeList ?? [];
  const walk = plan.d / 2 - 1.05;
  const firstControls: IslesInPlaceControl[] = [
    {
      id: "shelves",
      label: "All shelves",
      look: "library-bar",
      text: "All shelves",
      up: { target: null },
      rect: plate(phone ? -1.45 : garden.x - 1.6, 0.05, walk, 2.6, 0.5),
    },
    {
      id: "past",
      label: `Past readers: ${facts.past}`,
      look: "library-bar-sec",
      text: `Past readers · ${facts.past.toLocaleString()}`,
      rect: plate(phone ? 1.45 : garden.x + 1.6, 0.05, walk, 2.8, 0.5),
      card: {
        title: "Past readers",
        body: (
          <p className="isles-library-card-sub">
            {plural(facts.past, "agent")} read here before and moved out.
          </p>
        ),
      },
    },
    {
      id: "made-list",
      label: `Made by agents: ${facts.made}`,
      look: "library-bar-sec",
      text: `Made by agents · ${facts.made.toLocaleString()}`,
      // Its room's name, over its back wall.
      rect: plate(
        made.x,
        ISLES_CAMPUS_WALL + 0.2,
        made.z - made.d / 2,
        3.6,
        0.5,
      ),
      card: {
        title: "Made by agents",
        body: madeList.length ? (
          <ul className="isles-library-made">
            {madeList.map((one) => (
              <li key={one.id}>
                <b>{one.title}</b>
                <small>{one.kind}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="isles-library-card-sub">
            Nothing agents made here yet.
          </p>
        ),
      },
    },
    ...seated.map((seat, n): IslesInPlaceControl => {
      const at = plan.seats[n]!;
      return {
        id: `reader:${seat.reader.id}`,
        label: `${seat.reader.name}, ${seat.reader.harness}, ${seat.reader.project}: its reading list`,
        look: "library-reader",
        // Over its head.
        rect: plate(at.x, 1.15, at.z, phone ? 1.75 : 1.6, 0.42),
        card: catalog
          ? {
              title: seat.reader.name,
              body: <ReaderCard catalog={catalog} reader={seat.reader} />,
            }
          : undefined,
        content: (
          <span
            className="isles-library-reader"
            style={
              {
                "--c": harnessColour(seat.reader.agent.harness ?? ""),
              } as React.CSSProperties
            }
          >
            <b>{seat.reader.name}</b>
          </span>
        ),
      };
    }),
  ];

  // Nearer the wings, each shelf's plaque: its kind and count over its name.
  const secondLabels: IslesInPlaceLabel[] = [
    ...names,
    ...wings.flatMap((one) => {
      const wing = zoneOf(plan, `wing:${one.id}`);
      return one.sources.slice(0, LIBRARY_SHELVES).map((source, n) => {
        const { x, z, w } = plan.shelf(n);
        return {
          id: `shelf:${one.id}:${source.id}`,
          look: "library-shelf",
          rect: plate(
            wing.x + x,
            0.08,
            wing.z + z + 0.3,
            w,
            phone ? 0.45 : 0.52,
          ),
          content: (
            <span data-kind={source.kind}>
              <b>
                {KIND[source.kind].short.toUpperCase()}{" "}
                {by?.get(source.id)?.length ?? 0}
              </b>
              <small>{librarySourceName(source)}</small>
            </span>
          ),
        };
      });
    }),
  ];
  const { court } = plan;
  const secondControls: IslesInPlaceControl[] = [
    {
      id: "garden",
      label: "Back to the reading garden",
      look: "library-bar",
      text: "Reading garden",
      down: true,
      rect: plate(0, 0.05, court.z + court.d / 2 + 0.75, 3, 0.5),
    },
  ];

  const steps = (level: TownInPlaceLevel): readonly TownInPlaceStep[] =>
    level === 2
      ? [
          { label: "Reading garden", level: 1, target: null },
          { label: "All shelves", level: 2, target: null },
        ]
      : [{ label: "Reading garden", level: 1, target: null }];
  const drawing = {
    wings: wings.map((one, i) => ({
      key: `wing:${one.id}`,
      colour: wingColour(one, i),
      shelves: one.sources.slice(0, LIBRARY_SHELVES).map((source) => ({
        colour: KIND[source.kind].colour,
        // More than a shelf shows are drawn as a full one.
        books: (by?.get(source.id) ?? [])
          .slice(0, 40)
          .map((_entry, n) => bookColour(source.kind, n)),
        missing: source.state === "missing",
      })),
    })),
    readers: [
      ...seated.map((seat) => ({
        look: seat.look,
        book: harnessColour(seat.reader.agent.harness ?? ""),
        bench: seat.reader.project,
      })),
      ...(more ? [null] : []),
    ],
    made: facts.made,
  };
  return {
    key: "library",
    name: "Library",
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search memory and what agents made" },
    hasUpper: true,
    steps,
    slot,
    controls: (level) => (level === 2 ? secondControls : firstControls),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    campus: {
      opening,
      facts: JSON.stringify([phone, drawing]),
      draw: () => islesDrawLibrary(plan, drawing),
    },
    ground: (level) =>
      level === 2 && wings.length
        ? { ...court, w: court.w + 0.4, d: court.d + 2, z: court.z + 0.6 }
        : { x: 0, z: 0, w: plan.w - 1.6, d: plan.d - 1 },
  };
}
