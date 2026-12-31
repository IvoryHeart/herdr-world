import { useRef, type CSSProperties } from "react";
import {
  TownInPlaceChrome,
  TownInPlaceContext,
  TownInPlaceStage,
  useTownInPlaceController,
  type TownInPlaceController,
} from "./TownInPlaceLayer";
import { TownLibraryHall } from "./TownLibraryHall";
import { layoutTown, TOWN_SHAPES, type TownLayout } from "./townLayout";
import { townPlaceBoxes } from "./townPlaces";
import type { TownRendererHandle } from "./townRendererHandle";
import "./townInPlace.css";

/**
 * Town's Library opened in place, without Town's renderer: the in-place
 * controller, the Library's place, its stage in world pixels shifted so the
 * Library stands near the page's top left, and its hall over it. The camera does not move (no renderer); everything else is the
 * product's. For the Library's browser and DOM tests only.
 */

/** A small synthetic town: one host with one room. */
export function libraryFixtureLayout(): TownLayout {
  return layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  ).layout;
}

export function LibraryInPlaceFixture({
  layout,
  onController,
}: {
  layout: TownLayout;
  onController?(controller: TownInPlaceController): void;
}) {
  const renderer = useRef<TownRendererHandle | null>(null);
  const controller = useTownInPlaceController(renderer);
  onController?.(controller);
  const box = townPlaceBoxes(layout).find(([key]) => key === "library")![1];
  // The Library's top left, 40 px in and below room for the path and bar.
  const shift: CSSProperties = {
    position: "absolute",
    left: 0,
    top: 0,
    transform: `translate(${40 - box.x0}px, ${240 - box.y0}px)`,
  };
  return (
    <div
      className="town-world place-world"
      style={
        {
          position: "fixed",
          inset: 0,
          // As Town's shell: never a scroll box, so focus cannot scroll it.
          overflow: "clip",
          "--z": 1,
          "--iz": 1,
        } as CSSProperties
      }
    >
      <div style={shift}>
        <TownInPlaceContext.Provider value={controller}>
          <TownLibraryHall layout={layout} />
        </TownInPlaceContext.Provider>
        <TownInPlaceStage controller={controller} layout={layout} />
      </div>
      <TownInPlaceChrome controller={controller} />
    </div>
  );
}
