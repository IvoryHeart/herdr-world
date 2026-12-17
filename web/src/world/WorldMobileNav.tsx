import {
  Castle,
  Code2,
  type LucideIcon,
  PanelsTopLeft,
  StickyNote,
} from "lucide-react";
import type { WorldView } from "./worldViewRouting";
import { featuresIn } from "../features/FeatureHosts";
import "./WorldMobileNav.css";

type WorldViewDestination = {
  view: WorldView;
  label: string;
  Icon: LucideIcon;
  /** False: not in the phone's navigation (reached there by address). */
  phone: boolean;
};

const featureDestination = ({
  id: view,
  label,
  Icon,
  phone,
}: ReturnType<typeof featuresIn<"view">>[number]): WorldViewDestination => ({
  view,
  label,
  Icon,
  phone: phone !== false,
});

/** Every view in WORLD_VIEWS order: features before Town, then the rest. */
export const WORLD_VIEW_DESTINATIONS: readonly WorldViewDestination[] = [
  ...featuresIn("view")
    .filter(({ order }) => order < 0)
    .map(featureDestination),
  { view: "town", label: "Town", Icon: Castle, phone: true },
  { view: "board", label: "Board", Icon: StickyNote, phone: true },
  ...featuresIn("view")
    .filter(({ order }) => order >= 0)
    .map(featureDestination),
  { view: "code", label: "Code", Icon: Code2, phone: true },
  { view: "spaces", label: "Spaces", Icon: PanelsTopLeft, phone: true },
];

/** The phone's destinations: the views it lists, in the same order. */
export const WORLD_PHONE_DESTINATIONS = WORLD_VIEW_DESTINATIONS.filter(
  ({ phone }) => phone,
);

export function worldViewLabel(view: WorldView) {
  return view[0].toUpperCase() + view.slice(1);
}

/**
 * The phone's bottom navigation bar for World's root screens, following the
 * platform pattern: three to five destinations, icon over label, the current
 * one marked. Detail screens (a terminal, Spaces) hide it and show Back.
 */
export function WorldMobileNav({
  view,
  onSelect,
}: {
  view: WorldView;
  onSelect: (view: WorldView) => void;
}) {
  return (
    <nav className="world-mobile-nav" aria-label="World views">
      {WORLD_PHONE_DESTINATIONS.map(({ view: destination, label, Icon }) => (
        <button
          key={destination}
          type="button"
          aria-current={destination === view ? "page" : undefined}
          onClick={() => {
            if (destination !== view) onSelect(destination);
          }}
        >
          <span className="world-mobile-nav-icon">
            <Icon size={22} aria-hidden />
          </span>
          <span className="world-mobile-nav-label">{label}</span>
        </button>
      ))}
    </nav>
  );
}
