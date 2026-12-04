import { useLayoutEffect, useRef, type ReactNode } from "react";
import type {
  MemoryCatalog,
  MemoryEntry,
  MemoryLoadMode,
  MemorySource,
} from "../../../../shared/memory";
import type { ArtefactRoute } from "../memory/LibraryArtefacts";
import type { MemoryHostTarget } from "../memory/memoryClient";
import { LOAD_LABELS } from "../memory/memoryModel";
import type { Library } from "../memory/useLibrary";
import { townTerminalLookNow } from "./townAppearance";
import type {
  HallAnyReader,
  HallCase,
  HallPastReader,
  HallReader,
  LibraryKind,
} from "./townLibraryHall";
import {
  LIBRARY_KIND_COLOURS,
  libraryBustPixels,
  paintBust,
} from "./townLibraryHallPaint";

/**
 * What the Library's hall panes share (TownLibraryHall.tsx owns it): the
 * Library's host state, the lists the hall model derived from its catalog
 * and the view's own choices for this visit (the lit reader, the compared
 * one, the project chip, shut cases). Nothing here is stored.
 */
export type HallView = {
  lib: Library;
  host: MemoryHostTarget;
  catalog: MemoryCatalog;
  route: ArtefactRoute | null;
  phone: boolean;
  readers: readonly HallReader[];
  past: readonly HallPastReader[];
  /** The project chip: "all" or a project ID. */
  chip: string;
  /** The lit reader (A), the compared one (B) and their counted books. */
  lit: HallAnyReader | null;
  litB: HallAnyReader | null;
  litSet: ReadonlySet<string>;
  litBSet: ReadonlySet<string>;
  /** Live and past readers of the open book, by ID. */
  bookLit: ReadonlySet<string>;
  /** Books the settled search found (by line or name), or null. */
  found: ReadonlySet<string> | null;
  /** The reader's card shows (with `lit`). */
  card: boolean;
  tab: LibraryKind;
  onlyLit: boolean;
  cases: readonly HallCase[];
  shut: ReadonlySet<string>;
  /** Light `reader` and open its card, on `tab`; again on its name unlights. */
  choose(reader: HallAnyReader, tab?: LibraryKind): void;
  compareWith(id: string | null): void;
  clearLight(): void;
  closeCard(): void;
  setTab(kind: LibraryKind): void;
  setOnlyLit(on: boolean): void;
  setChip(id: string): void;
  toggleCase(id: string): void;
  openAllCases(): void;
  openEntry(source: MemorySource, entry: MemoryEntry, line?: number): void;
  addEntry(source: MemorySource, path: string | null): void;
};

/** A kind's spine colour; a read-only rule's is its own. */
export const kindColour = (kind: LibraryKind | "agent" | "readonly") =>
  LIBRARY_KIND_COLOURS[kind];

/** A source's spine colour: subagent memory is purple. */
export const sourceColour = (source: MemorySource) =>
  source.scope === "agent"
    ? LIBRARY_KIND_COLOURS.agent
    : LIBRARY_KIND_COLOURS[source.kind];

const MODE_CLASS: Record<MemoryLoadMode, string> = {
  "startup-candidate": "l-start",
  "on-demand": "l-needed",
  shadowed: "l-hidden",
  empty: "l-empty",
  refused: "l-refused",
};

/** A load badge: the mode's words, never colour alone. */
export function LoadBadge({
  mode,
  prefix,
  title,
}: {
  mode: MemoryLoadMode;
  prefix?: string;
  title?: string;
}) {
  return (
    <span className={`lamp-badge ${MODE_CLASS[mode]}`} title={title}>
      {prefix ? `${prefix} · ` : ""}
      {LOAD_LABELS[mode]}
    </span>
  );
}

export function Badge({
  tone,
  children,
}: {
  tone: string;
  children: ReactNode;
}) {
  return <span className={`lamp-badge ${tone}`}>{children}</span>;
}

/**
 * A pixel canvas: `w` × `h` art pixels shown `scale` times larger, painted
 * again only when `facts` change. The art is decoration (aria-hidden); a
 * test DOM without a 2D context paints nothing.
 */
export function PixelCanvas({
  w,
  h,
  scale,
  facts,
  paint,
  className,
}: {
  w: number;
  h: number;
  scale: number;
  facts: string;
  paint(g: CanvasRenderingContext2D): void;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const draw = useRef(paint);
  draw.current = paint;
  useLayoutEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext?.("2d") ?? null;
    if (!canvas || !g) return;
    canvas.width = w;
    canvas.height = h;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, w, h);
    draw.current(g);
  }, [w, h, facts]);
  return (
    <canvas
      ref={ref}
      className={className ? `lamp-pixel ${className}` : "lamp-pixel"}
      aria-hidden="true"
      style={{ width: w * scale, height: h * scale }}
    />
  );
}

/** A reader's 20 × 20 bust in its Town look; a past reader's is greyed. */
export function Face({
  host,
  reader,
  size,
}: {
  host: MemoryHostTarget;
  reader: { id: string; live: boolean };
  size: number;
}) {
  const agent = reader.live ? host.agents?.[reader.id] : undefined;
  const look = townTerminalLookNow(
    host.connection_id,
    agent?.terminal ?? null,
    agent?.node ?? reader.id,
  );
  const facts = `${reader.id}|${reader.live}|${JSON.stringify(look)}`;
  return (
    <PixelCanvas
      w={20}
      h={20}
      scale={size / 20}
      facts={facts}
      paint={(g) =>
        paintBust(g, libraryBustPixels(look, reader.id, !reader.live))
      }
    />
  );
}

/** Line icons in the style guide's stroke, sized by the text around them. */
export const HallIcon = {
  x: (
    <svg className="lamp-i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  ),
  back: (
    <svg className="lamp-i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  ),
  search: (
    <svg className="lamp-i" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  ),
  chev: (
    <svg className="lamp-i lamp-chev" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  plus: (
    <svg className="lamp-i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  lamp: (
    <svg className="lamp-i lamp-small" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 2h6l3 8H6z" />
      <path d="M12 10v8M8 22h8" />
    </svg>
  ),
};

export const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;
