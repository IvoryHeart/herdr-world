import type { CSSProperties } from "react";
import { CircleGeometry, type Object3D } from "three";
import { townLetterAge } from "../places/post/model";
import type { TownInPlaceStep } from "../spatial/inPlace";
import type { TownLook } from "../spatial/look";
import { letters } from "./islesCivicArt";
import { islesFigure } from "./islesFigure";
import {
  gableGeo,
  type IslesKit,
  islesPrototypeFrame,
  islesPrototypeRect,
  lit,
} from "./islesKit";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesInPlacePlace,
} from "./islesPlaceController";
import { ISLES_GROUND } from "./islesPlaces";
import "./islesCivicInside.css";

/**
 * The Post office opened in place in the World view (world-view design D6,
 * D7): the prototype's counter (docs/design/world-view/prototype.html, the
 * post office's `build`, `buildWindow` and `syncQueue`), in its units. The
 * Agents window is what waits on you, as Needs you lists it (needsYou.ts):
 * the questions agents asked you and the agents blocked on their own, the
 * first three standing at the counter with their letters, each a tag in
 * front that opens its card. World reads no mail or chat, so those windows
 * say so. One level: the counter.
 */

const FL = 0.27;
const WH = 3.4;
const BZ = -3.0;
const FZ = 0.9;
const WX = [-2.75, 0, 2.75] as const;
/** At the counter: the first agents waiting, the rest in the column. */
const QUEUE = 3;

const cream = lit("#f3ead6");
const brick = lit("#a5452f");
const greenF = lit("#1f4a35");
const envelope = lit("#fbf8f1");
const brass = lit("#c9a24a");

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

function window_(k: IslesKit, x: number, kind: (typeof WINDOWS)[number]) {
  const g = k.grp(x, 0, BZ + 0.06);
  const top = WH - 0.66;
  const bot = FL + 1.0;
  const h = top - bot;
  const W = 2.4;
  k.box(W, h, 0.06, lit("#2b2018"), 0, bot + h / 2, -0.02, g);
  k.box(W + 0.12, 0.14, 0.16, lit(kind.col), 0, top + 0.07, 0.08, g);
  if (kind.k === "agents") {
    // Pigeonholes with envelopes.
    k.box(
      W - 0.2,
      h - 0.25,
      0.25,
      lit("#6e4a30"),
      0,
      bot + h / 2 + 0.05,
      0.1,
      g,
    );
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 6; c++) {
        const cx = -0.95 + c * 0.38;
        const cy = bot + 0.35 + r * 0.38;
        k.box(0.34, 0.32, 0.02, lit("#3b2a1e"), cx, cy, 0.23, g);
        if ((r * 7 + c * 3) % 4 === 0)
          k.box(0.24, 0.15, 0.02, envelope, cx, cy - 0.04, 0.25, g);
      }
  } else if (kind.k === "mail") {
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 6; c++)
        k.box(
          0.28,
          0.18,
          0.02,
          envelope,
          -0.85 + c * 0.34,
          top - 0.3 - r * 0.28,
          0.12,
          g,
        ).rotation.z = (((r + c) % 3) - 1) * 0.06;
    for (let c = 0; c < 4; c++) {
      k.box(
        0.46,
        0.5,
        0.4,
        lit("#b48a5a"),
        -0.78 + c * 0.52,
        bot + 0.28,
        0.2,
        g,
      );
      k.box(
        0.46,
        0.05,
        0.4,
        lit("#8a6a42"),
        -0.78 + c * 0.52,
        bot + 0.55,
        0.2,
        g,
      );
    }
  } else {
    k.box(W - 0.2, 0.06, 0.3, lit("#6e4a30"), 0, bot + 0.75, 0.14, g);
    ["#7a5bd6", "#2fa86a", "#3a8fd8", "#5865f2"].forEach((colour, i) => {
      const px = -0.8 + i * 0.53;
      k.box(0.3, 0.5, 0.06, lit("#22262c"), px, bot + 1.03, 0.16, g);
      k.box(0.24, 0.4, 0.01, lit(colour), px, bot + 1.04, 0.195, g);
    });
    for (let i = 0; i < 9; i++)
      k.box(
        0.12,
        0.12,
        0.01,
        lit(["#f0c04a", "#e2789a", "#8fd0ff"][i % 3]!),
        -1.0 + i * 0.25,
        top - 0.25 - Math.sin((i / 8) * Math.PI) * 0.15,
        0.12,
        g,
      ).rotation.z = Math.PI / 4;
  }
  // The brass grille.
  for (let i = 0; i < 13; i++)
    k.cyl(
      0.012,
      0.012,
      h - 0.1,
      4,
      brass,
      -1.15 + i * 0.19,
      bot + h / 2,
      0.42,
      g,
    );
  k.box(W, 0.04, 0.04, brass, 0, bot + 0.05, 0.42, g);
  k.box(W, 0.04, 0.04, brass, 0, top - 0.05, 0.42, g);
  for (const s of [-1, 1])
    k.box(0.16, h + 0.2, 0.2, cream, s * (W / 2 + 0.08), bot + h / 2, 0.1, g);
}

function trolley(k: IslesKit, x: number, z: number, ry: number) {
  const t: Object3D = k.grp(x, FL, z, undefined, ry);
  k.box(0.9, 0.5, 0.55, lit("#6b7a86"), 0, 0.55, 0, t);
  k.box(0.86, 0.06, 0.5, lit("#55606a"), 0, 0.82, 0, t);
  for (let i = 0; i < 5; i++)
    k.box(
      0.24,
      0.03,
      0.16,
      envelope,
      -0.3 + i * 0.15,
      0.86 + (i % 2) * 0.03,
      -0.05 + (i % 3) * 0.06,
      t,
    ).rotation.y = i * 0.4;
  k.cyl(0.02, 0.02, 0.7, 5, lit("#39424b"), -0.48, 0.9, 0, t).rotation.z = 0.5;
  for (const [wx, wz] of [
    [-0.35, -0.22],
    [0.35, -0.22],
    [-0.35, 0.22],
    [0.35, 0.22],
  ] as const)
    k.cyl(0.08, 0.08, 0.05, 10, lit("#222222"), wx, 0.1, wz, t).rotation.x =
      Math.PI / 2;
}

/** The counter's room, from the plot's centre on the ground. */
function counter(k: IslesKit, facts: IslesPostFacts) {
  // The prototype's parquet: short boards in a checker of rows.
  k.parquet(7.9, FZ - BZ, 0, FL + 0.03, (FZ + BZ) / 2, undefined, {
    length: 7.9 / 24,
    hue: [28, 28],
    sat: [38, 48],
    light: [36, 48],
  });
  for (const x of [-4.1, 4.1]) {
    k.box(0.3, WH, FZ - BZ + 0.1, brick, x, WH / 2 + 0.1, (FZ + BZ) / 2);
    // Brick courses on the wall's inner face.
    const face = k.grp(x - Math.sign(x) * 0.152, 0, (FZ + BZ) / 2);
    face.rotation.y = ((Math.sign(x) * Math.PI) / 2) * -1;
    k.courses(FZ - BZ, WH - FL, 0, FL, 0, face);
    k.box(0.42, 0.2, FZ - BZ + 0.3, cream, x, WH + 0.15, (FZ + BZ) / 2);
  }
  // The back wall: green-painted, its sign, three windows.
  k.box(7.9, WH - FL, 0.12, lit("#2a5a42"), 0, (WH + FL) / 2, BZ);
  k.box(7.9, 0.38, 0.1, lit("#1f4a33"), 0, WH - 0.24, BZ + 0.12);
  letters(
    k,
    "POST OFFICE",
    0.06,
    0,
    WH - 0.24,
    BZ + 0.18,
    lit("#f3ead6"),
    undefined,
    "caps",
  );
  k.box(7.9, 0.14, 0.08, greenF, 0, WH - 0.5, BZ + 0.14);
  // The slate roof behind, with the envelope clock.
  k.mesh(gableGeo(8.6, 1.8, 1.3), lit("#5c6470"), 0, WH + 0.15, BZ - 0.8);
  k.box(8.6, 0.2, 2.0, cream, 0, WH + 0.1, BZ - 0.8);
  k.mesh(new CircleGeometry(0.48, 20), envelope, 0, WH + 0.72, BZ - 0.2);
  k.box(0.5, 0.32, 0.02, lit("#e8dcc4"), 0, WH + 0.72, BZ - 0.18);
  WINDOWS.forEach((kind, i) => window_(k, WX[i], kind));
  // The long counter.
  const wood = lit("#7a5135");
  const woodD = lit("#5e3c26");
  k.box(7.9, 0.9, 0.55, wood, 0, FL + 0.45, BZ + 0.75);
  k.box(7.98, 0.08, 0.66, lit("#4a2e1e"), 0, FL + 0.93, BZ + 0.75);
  for (let i = 0; i < 9; i++)
    k.box(0.7, 0.55, 0.03, woodD, -3.5 + i * 0.875, FL + 0.45, BZ + 1.03);
  for (const x of [-1.38, 1.38])
    k.box(0.12, 0.95, 0.6, greenF, x, FL + 0.47, BZ + 0.75);
  // The mail trolley and a bench.
  trolley(k, 3.3, -0.2, -0.4);
  k.box(1.4, 0.1, 0.4, woodD, -3.3, FL + 0.45, -0.1);
  for (const x of [-3.85, -2.75])
    k.box(0.08, 0.42, 0.36, lit("#39424b"), x, FL + 0.22, -0.1);
  // The first agents waiting, at the counter with their letters.
  facts.letters.slice(0, QUEUE).forEach((letter, i) =>
    islesFigure(
      k,
      letter.look,
      "letter",
      { x: -3.45 + i * 0.8, y: FL, z: BZ + 1.75 },
      {
        scale: 0.78,
        seal: letter.kind === "asks" ? "#c0392b" : "#c9a24a",
      },
    ),
  );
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
 * The Post office opened in place at `at` (its floor's centre in world
 * metres; its building's centre `dz` in front of its plot's). `open` shows
 * Needs you at an item's key, or at its start.
 */
export function islesPostPlace(
  facts: IslesPostFacts,
  at: { x: number; y: number; z: number },
  building: { w: number; h: number; d: number },
  dz: number,
  phone: boolean,
  open: (key?: string) => void,
): IslesInPlacePlace {
  const rect = islesPrototypeRect(at, ISLES_GROUND, dz);
  const waiting = facts.letters.length;
  const labels: IslesInPlaceLabel[] = WINDOWS.map((kind, i) => ({
    id: `window:${kind.k}`,
    look: "post-plaque",
    rect: rect(WX[i], WH - 0.62, BZ + 0.5, 2.2, 0.5),
    content: (
      <span style={{ "--c": kind.col } as CSSProperties}>
        <b>{kind.name}</b>
        <small>
          {kind.k === "agents"
            ? waiting
              ? `${waiting} new letter${waiting === 1 ? "" : "s"}`
              : "no letters"
            : "not connected"}
        </small>
      </span>
    ),
  }));
  for (const [i, kind] of WINDOWS.entries())
    if (kind.k !== "agents" || !waiting)
      labels.push({
        id: `none:${kind.k}`,
        look: "post-none",
        rect: rect(WX[i], 0.3, FZ + 1.2, 2.2, 0.4),
        content: (
          <span>
            {kind.k === "agents"
              ? "No letters"
              : "World reads no " + kind.name.toLowerCase()}
          </span>
        ),
      });
  if (facts.outgoing.waiting || facts.outgoing.checks)
    labels.push({
      id: "trolley",
      look: "post-none",
      rect: rect(3.3, FL + 1.3, -0.2, 2.2, 0.4),
      content: (
        <span>
          {facts.outgoing.waiting
            ? `${facts.outgoing.waiting} answer${facts.outgoing.waiting === 1 ? "" : "s"} on the way`
            : `${facts.outgoing.checks} to check`}
        </span>
      ),
    });
  const shown = facts.letters.slice(0, phone ? 2 : 3);
  const more = waiting - shown.length;
  const controls: IslesInPlaceControl[] = [
    ...shown.map(
      (letter, n): IslesInPlaceControl => ({
        id: `letter:${letter.key}`,
        label: `${letter.name}: ${letter.kind === "asks" ? "question" : "blocked"}, ${age(letter, facts.now)}`,
        look: "post-tag",
        rect: rect(WX[0], 0.3 - n * 0.78, FZ + 1.2, 2.6, 0.62),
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
      }),
    ),
    ...(more > 0
      ? [
          {
            id: "more",
            label: `${more} more waiting: open Needs you`,
            look: "post-more",
            text: `+ ${more} more`,
            rect: rect(WX[0], 0.3 - shown.length * 0.78, FZ + 1.2, 1.4, 0.4),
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
    drawing: {
      key: "post-office",
      at,
      size: building,
      rise: 0,
      walls: 0xa5452f,
      civic: true,
      facts: JSON.stringify(
        facts.letters
          .slice(0, QUEUE)
          .map((letter) => [letter.key, letter.kind, letter.look]),
      ),
      inside: [],
      upper: [],
      art: { inside: (k) => counter(k, facts) },
    },
    frame: () =>
      islesPrototypeFrame(
        rect,
        0,
        phone ? 0.9 : 2.0,
        -0.2,
        phone ? 36 : 17.5,
        phone,
      ),
  };
}
