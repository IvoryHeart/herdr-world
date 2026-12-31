import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { openCommandBox } from "../../commandBoxKey";
import { useLayer } from "../../layerStack";
import type {
  InPlaceControl,
  InPlaceDriver,
  InPlaceNav,
  InPlaceSearchHit,
  TownInPlaceLevel,
} from "./inPlace";

/** Words typed before the field looks, as the prototype's. */
const IN_PLACE_SEARCH_MIN = 2;
/** At most this many found, the rest behind "Top 8". */
const IN_PLACE_SEARCH_MAX = 8;
/** The gap under the location path, in pixels. */
const GAP = 8;

/** Every word of `query` in `text`, any case. */
function matches(query: string, text: string) {
  const haystack = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/**
 * @internal
 * What a place's search finds without a `find` of its own: its own
 * controls on its first level and the level shown, by their names and their
 * cards' titles. Going to one does what pressing it does, from its level.
 */
export function inPlaceControlHits(
  place: Pick<InPlaceNav, "controls">,
  driver: Pick<InPlaceDriver, "stepTo" | "showCard"> & {
    state: { open: { level: TownInPlaceLevel; target: string | null } | null };
  },
  query: string,
): InPlaceSearchHit[] {
  const open = driver.state.open;
  if (!open) return [];
  const levels: { level: TownInPlaceLevel; target: string | null }[] = [
    { level: 1, target: null },
    ...(open.level === 2 ? [{ level: 2 as const, target: open.target }] : []),
  ];
  const seen = new Set<string>();
  const hits: InPlaceSearchHit[] = [];
  for (const { level, target } of levels)
    for (const control of place.controls(level, target)) {
      // Only what pressing opens or does; a step back is not a find.
      if (control.down || !(control.card || control.up || control.run))
        continue;
      if (seen.has(control.id)) continue;
      // A card's title, else its name up to its first colon
      // ("example-org/gadgets: v1.4 · 3 waiting. Walk the pier").
      const title =
        control.card?.title ?? control.label.split(/:\s/)[0] ?? control.label;
      if (!matches(query, `${control.label} ${title}`)) continue;
      seen.add(control.id);
      // Its name less the title it repeats ("Reviewer, <harness> · high").
      const detail = control.label.startsWith(title)
        ? control.label.slice(title.length).replace(/^[\s,:.·]+/, "")
        : control.label;
      hits.push({
        id: control.id,
        title,
        ...(detail ? { detail } : {}),
        go: () => press(driver, control, level, target),
      });
    }
  return hits;
}

/** Press `control` on `level`, stepping there first. */
function press(
  driver: Pick<InPlaceDriver, "stepTo" | "showCard"> & {
    state: { open: { level: TownInPlaceLevel; target: string | null } | null };
  },
  control: InPlaceControl,
  level: TownInPlaceLevel,
  target: string | null,
) {
  const open = driver.state.open;
  if (!open) return;
  if (open.level !== level || (level === 2 && open.target !== target))
    driver.stepTo(level, level === 2 ? target : undefined);
  if (control.card) {
    if (control.up) driver.stepTo(2, control.up.target);
    driver.showCard(control.id);
  } else if (control.up) driver.stepTo(2, control.up.target);
  else control.run?.();
}

/**
 * A place's search field under the location path, the same in every place
 * that has one: it lists what it finds there as it is typed (at most eight,
 * from two letters), Enter or a press goes to one, × and Escape clear it,
 * and when nothing here matches it offers One search with the same words.
 * With nothing typed, Escape steps out one layer, as anywhere in World.
 */
export function InPlaceSearch({
  place,
  driver,
}: {
  place: InPlaceNav;
  driver: InPlaceDriver;
}) {
  const spec = place.search!;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const words = query.trim();
  const looking = words.length >= IN_PLACE_SEARCH_MIN;
  const found = useMemo(
    () =>
      looking
        ? (spec.find?.(words) ?? inPlaceControlHits(place, driver, words))
        : [],
    [looking, spec, words, place, driver],
  );
  const shown = found.slice(0, IN_PLACE_SEARCH_MAX);
  const at = Math.min(active, Math.max(0, shown.length - 1));
  const clear = () => {
    setQuery("");
    setActive(0);
  };
  // While it is focused and holds words it is the top layer: Escape (and
  // Back) clear it first; with nothing typed they step out as anywhere.
  const [focused, setFocused] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  // Under the location path it stands below the path's last row, however
  // many rows the path grows (a phone's picker and away line), so it never
  // covers them; in a place's own bar it stays in the bar's flow.
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const parent = box.current?.parentElement;
    const path = parent?.querySelector<HTMLElement>(
      ":scope > .town-in-place-path",
    );
    if (!parent || !path) return;
    // The path and its slot, which a phone draws on rows of its own.
    const rows = () => [
      path,
      ...path.querySelectorAll<HTMLElement>(":scope > .town-in-place-slot"),
    ];
    const place = () => {
      const bottom = Math.max(
        ...rows().map((row) => row.getBoundingClientRect().bottom),
      );
      setTop(bottom - parent.getBoundingClientRect().top + GAP);
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(place);
    for (const row of rows()) watch.observe(row);
    return () => watch.disconnect();
  }, []);
  useLayer(focused && query !== "", clear, {
    element: () => box.current,
    stays: true,
  });
  const go = (hit: InPlaceSearchHit) => {
    clear();
    hit.go();
  };
  return (
    <div
      ref={box}
      className="town-in-place-search"
      role="search"
      style={top === null ? undefined : { top }}
    >
      <span className="town-in-place-search-icon" aria-hidden="true" />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={`Search ${place.name}`}
        aria-autocomplete="list"
        aria-expanded={looking}
        aria-controls={`${id}-found`}
        aria-activedescendant={
          looking && shown.length ? `${id}-${at}` : undefined
        }
        placeholder={spec.placeholder}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (!shown.length) return;
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((at + step + shown.length) % shown.length);
          } else if (event.key === "Enter") {
            const hit = shown[at];
            if (!hit) return;
            event.preventDefault();
            go(hit);
          }
        }}
      />
      {query ? (
        <button
          type="button"
          className="town-in-place-search-clear"
          aria-label="Clear search"
          onClick={() => {
            clear();
            input.current?.focus();
          }}
        >
          ×
        </button>
      ) : null}
      {looking ? (
        <div className="town-in-place-search-found" id={`${id}-found`}>
          {shown.length ? (
            <>
              <p className="town-in-place-search-count" aria-live="polite">
                {found.length > IN_PLACE_SEARCH_MAX
                  ? `Top ${IN_PLACE_SEARCH_MAX} of ${found.length}`
                  : `${found.length} found`}
              </p>
              <ul role="listbox" aria-label={`Found in ${place.name}`}>
                {shown.map((hit, index) => (
                  <li
                    key={hit.id}
                    id={`${id}-${index}`}
                    role="option"
                    aria-selected={index === at}
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => go(hit)}
                    >
                      <b>{hit.title}</b>
                      {hit.detail ? <small>{hit.detail}</small> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="town-in-place-search-none" aria-live="polite">
              <p>
                Nothing in the {place.name} matches “{words}”.
              </p>
              <button
                type="button"
                onClick={() => {
                  clear();
                  openCommandBox({ query: words });
                }}
              >
                Search all of World
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
