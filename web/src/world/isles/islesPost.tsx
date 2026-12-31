import type { CSSProperties } from "react";
import { townLetterAge } from "../places/post/model";
import { postCampus, zoneOf } from "../spatial/civicCampus";
import type { TownInPlaceStep } from "../spatial/inPlace";
import type { TownLook } from "../spatial/look";
import type { RoomOpening } from "../spatial/makeRoom";
import {
  ISLES_CAMPUS_FLOOR,
  ISLES_CAMPUS_WALL,
  IslesCampusBuilder,
  type IslesCampusParts,
  islesCampusPlates,
} from "./islesCampus";
import { islesFigure } from "./islesFigure";
import { type IslesKit, lit } from "./islesKit";
import type {
  IslesCampusPlace,
  IslesInPlaceControl,
  IslesInPlaceLabel,
} from "./islesPlaceController";
import "./islesCivicInside.css";

/**
 * The Post office opened in place in the World view (world-view design D6,
 * D7): three counters on one floor, side by side (spatial/civicCampus.ts).
 * At the Agents counter stands what waits on you, as Needs you lists it
 * (needsYou.ts): the questions agents asked you and the agents blocked on
 * their own, the first six before their pigeonholes with their letters,
 * each under a tag that opens its card. World reads no mail or chat, so
 * those counters say so.
 */

const envelope = lit("#fbf8f1");
const brass = lit("#c9a24a");
const wood = lit("#7a5135");
const woodD = lit("#4a2e1e");

/** A letter at the counter: a question an agent asked you, or a blocked agent. */
export type IslesPostLetter = {
  /** Needs you's key for it (needsYou.ts). */
  key: string;
  kind: "asks" | "needs";
  name: string;
  look: TownLook;
  /** When it asked, or when the blocked agent last moved. */
  at: number;
  /** The question asked, and its options; null for a blocked agent. */
  question: string | null;
  options: readonly string[];
};

export type IslesPostFacts = {
  letters: readonly IslesPostLetter[];
  /** Your answers still on their way, and those needing a look. */
  outgoing: { waiting: number; checks: number };
  /** The view's clock, to the minute. */
  now: number;
};

const WINDOWS = [
  { k: "agents", name: "Agents", col: "#7a2633" },
  { k: "mail", name: "Mail", col: "#c9a24a" },
  { k: "chats", name: "Chats", col: "#3a6ea5" },
] as const;

/** A counter's cabinet along its back wall, in prototype units. */
function cabinet(k: IslesKit, kind: (typeof WINDOWS)[number]["k"]) {
  const W = 9.4;
  if (kind === "agents") {
    // Pigeonholes with envelopes.
    k.box(W, 1.7, 0.5, lit("#6e4a30"), 0, 0.85, 0);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 14; c++) {
        const x = -4.23 + c * 0.65;
        const y = 0.36 + r * 0.5;
        k.box(0.54, 0.4, 0.02, lit("#3b2a1e"), x, y, 0.26);
        if ((r * 7 + c * 3) % 4 === 0)
          k.box(0.36, 0.2, 0.03, envelope, x, y - 0.06, 0.28);
      }
    // Some lie sorted along its top, seen from above.
    for (let c = 0; c < 7; c++)
      k.box(0.5, 0.03, 0.3, envelope, -3.9 + c * 1.3, 1.72, 0).rotation.y =
        c * 0.7;
  } else if (kind === "mail") {
    // Shut parcels on a low rack.
    k.box(W, 0.5, 0.7, lit("#6e4a30"), 0, 0.25, 0);
    for (let c = 0; c < 8; c++) {
      const h = 0.55 + (c % 3) * 0.16;
      k.box(0.86, h, 0.6, lit("#b48a5a"), -4.1 + c * 1.17, 0.5 + h / 2, 0);
      k.box(0.12, 0.02, 0.62, lit("#8a6a42"), -4.1 + c * 1.17, 0.51 + h, 0);
    }
  } else {
    // Screens, none of them on: World reads no chats.
    k.box(W, 0.8, 0.7, lit("#6e4a30"), 0, 0.4, 0);
    for (let c = 0; c < 6; c++) {
      k.box(0.9, 0.8, 0.12, lit("#22262c"), -4 + c * 1.6, 1.25, 0);
      k.box(0.76, 0.64, 0.02, lit("#3b4149"), -4 + c * 1.6, 1.25, 0.07);
    }
  }
}

/** The mail trolley your answers leave on. */
function trolley(k: IslesKit) {
  k.box(0.9, 0.5, 0.55, lit("#6b7a86"), 0, 0.55, 0);
  k.box(0.86, 0.06, 0.5, lit("#55606a"), 0, 0.82, 0);
  for (let i = 0; i < 5; i++)
    k.box(
      0.24,
      0.03,
      0.16,
      envelope,
      -0.3 + i * 0.15,
      0.86 + (i % 2) * 0.03,
      -0.05 + (i % 3) * 0.06,
    ).rotation.y = i * 0.4;
  k.cyl(0.02, 0.02, 0.7, 5, lit("#39424b"), -0.48, 0.9, 0).rotation.z = 0.5;
}

/** Where the trolley stands, from the Agents counter's middle: the side a part row leaves free. */
const TROLLEY = { x: 2.2, z: 1.95 };
const trolleySide = (phone: boolean) => (phone ? 1 : -1);

/** Draws the counters: their rooms, cabinets and whoever waits. */
function drawPost(
  plan: ReturnType<typeof postCampus>,
  facts: IslesPostFacts,
  phone: boolean,
): IslesCampusParts {
  const build = new IslesCampusBuilder();
  const y = ISLES_CAMPUS_FLOOR;
  build.garden(plan.w, plan.d);
  build.hedge(plan.w, plan.d);
  build.walks(plan);
  for (const kind of WINDOWS) {
    const zone = zoneOf(plan, kind.k);
    const read = kind.k === "agents";
    build.room(zone, read ? 0xb98a5c : 0xb9b7b1, read ? kind.col : 0x8f8c86);
    if (read)
      build.box(zone.w - 0.5, 0.012, zone.d - 0.5, 0xe4cfa6, zone.x, y, zone.z);
    const back = zone.z - zone.d / 2;
    build.kit(zone.x, y, back + 0.3, (k) => cabinet(k, kind.k));
    // The long counter before it, a brass rail along its top.
    build.kit(zone.x, y, back + 1.15, (k) => {
      k.box(9.4, 0.9, 0.6, read ? wood : lit("#8d8983"), 0, 0.45, 0);
      k.box(9.56, 0.08, 0.72, read ? woodD : lit("#6f6b66"), 0, 0.94, 0);
      if (read) k.box(9.4, 0.05, 0.05, brass, 0, 1.08, 0.26);
    });
  }
  const agents = zoneOf(plan, "agents");
  build.kit(
    agents.x + trolleySide(phone) * TROLLEY.x,
    y,
    agents.z + TROLLEY.z,
    trolley,
  );
  // A pillar box by the gate.
  build.kit(1.3, 0, plan.d / 2 - 0.55, (k) => {
    k.cyl(0.3, 0.3, 1.4, 12, lit("#b3202a"), 0, 0.7, 0);
    k.sphere(0.32, lit("#b3202a"), 0, 1.4, 0);
    k.box(0.34, 0.07, 0.04, lit("#1d1a18"), 0, 1.15, 0.3);
  });
  // Whoever waits, first at the counter, each with its letter.
  plan.queue.forEach((at, n) => {
    const letter = facts.letters[n]!;
    build.kit(at.x, y, at.z, (k) =>
      islesFigure(
        k,
        letter.look,
        "letter",
        { x: 0, y: 0, z: 0 },
        { seal: letter.kind === "asks" ? "#c0392b" : "#c9a24a" },
      ),
    );
  });
  return build.parts;
}

const age = (letter: IslesPostLetter, now: number) =>
  townLetterAge(letter.at, now).replace(" ago", "");

/** A letter's card: the question and its options, or why the agent is blocked. */
function LetterCard({
  letter,
  open,
}: {
  letter: IslesPostLetter;
  open(key: string): void;
}) {
  return (
    <div className="isles-library-card">
      {letter.question ? (
        <>
          <p>{letter.question}</p>
          {letter.options.length ? (
            <ul>
              {letter.options.map((option) => (
                <li key={option}>{option}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="isles-library-card-sub">
          Blocked on its own question, waiting for you.
        </p>
      )}
      <button
        type="button"
        className="isles-post-answer"
        onClick={() => open(letter.key)}
      >
        {letter.question ? "Answer in Needs you" : "Open in Needs you"}
      </button>
    </div>
  );
}

/**
 * The Post office opened in place from `building` (islesCampusBase). `open`
 * shows Needs you at an item's key, or at its start.
 */
export function islesPostPlace(
  facts: IslesPostFacts,
  building: Pick<RoomOpening, "key" | "island" | "base">,
  phone: boolean,
  open: (key?: string) => void,
): IslesCampusPlace {
  const waiting = facts.letters.length;
  const plan = postCampus(waiting, phone);
  const { opening, plate } = islesCampusPlates(building, plan);
  const agents = zoneOf(plan, "agents");
  const front = (zone: { z: number; d: number }) => zone.z + zone.d / 2 - 0.4;
  const labels: IslesInPlaceLabel[] = WINDOWS.flatMap((kind) => {
    const zone = zoneOf(plan, kind.k);
    const read = kind.k === "agents";
    return [
      {
        id: `window:${kind.k}`,
        look: "post-plaque",
        rect: plate(
          zone.x,
          ISLES_CAMPUS_WALL + 0.2,
          zone.z - zone.d / 2,
          2.6,
          0.62,
        ),
        content: (
          <span style={{ "--c": kind.col } as CSSProperties}>
            <b>{kind.name}</b>
            <small>
              {read
                ? waiting
                  ? `${waiting} new letter${waiting === 1 ? "" : "s"}`
                  : "no letters"
                : "not connected"}
            </small>
          </span>
        ),
      },
      ...(read && waiting
        ? []
        : [
            {
              id: `none:${kind.k}`,
              look: "post-none",
              rect: plate(zone.x, 0.3, zone.z + 0.7, 3, 0.5),
              content: (
                <span>
                  {read
                    ? "No letters"
                    : "World reads no " + kind.name.toLowerCase()}
                </span>
              ),
            },
          ]),
    ];
  });
  if (facts.outgoing.waiting || facts.outgoing.checks)
    labels.push({
      id: "trolley",
      look: "post-none",
      rect: plate(
        agents.x + trolleySide(phone) * 1.5,
        0.12,
        front(agents),
        2.7,
        0.4,
      ),
      content: (
        <span>
          {facts.outgoing.waiting
            ? `${facts.outgoing.waiting} answer${facts.outgoing.waiting === 1 ? "" : "s"} on the way`
            : `${facts.outgoing.checks} to check`}
        </span>
      ),
    });
  const more = waiting - plan.queue.length;
  const controls: IslesInPlaceControl[] = [
    ...plan.queue.map((at, n): IslesInPlaceControl => {
      const letter = facts.letters[n]!;
      return {
        id: `letter:${letter.key}`,
        label: `${letter.name}: ${letter.kind === "asks" ? "question" : "blocked"}, ${age(letter, facts.now)}`,
        look: "post-tag",
        // Over its head.
        rect: plate(at.x, 1.45, at.z, 1.72, 0.58),
        card: {
          title: letter.name,
          body: <LetterCard letter={letter} open={open} />,
        },
        content: (
          <span className="isles-post-tag" data-kind={letter.kind}>
            <b>{letter.name}</b>
            <small>
              {letter.kind === "asks" ? "? Question" : "! Blocked"} ·{" "}
              {age(letter, facts.now)}
            </small>
          </span>
        ),
      };
    }),
    ...(more > 0
      ? [
          {
            id: "more",
            label: `${more} more waiting: open Needs you`,
            look: "post-more",
            text: `+ ${more} more`,
            rect: plate(
              agents.x - trolleySide(phone) * 1.9,
              0.12,
              front(agents),
              1.7,
              0.44,
            ),
            run: () => open(),
          } satisfies IslesInPlaceControl,
        ]
      : []),
  ];
  const steps = (): readonly TownInPlaceStep[] => [
    { label: "Counter", level: 1, target: null },
  ];
  return {
    key: "post-office",
    name: "Post office",
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search letters: agent, question, sender" },
    hasUpper: false,
    steps,
    controls: () => controls,
    labels: () => labels,
    campus: {
      opening,
      facts: JSON.stringify([
        facts.letters
          .slice(0, plan.queue.length)
          .map((letter) => [letter.key, letter.kind, letter.look]),
        phone,
      ]),
      draw: () => drawPost(plan, facts, phone),
    },
    ground: () => ({ x: 0, z: 0, w: plan.w, d: plan.d }),
  };
}
