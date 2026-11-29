import { memo } from "react";
import { LayoutDashboard } from "lucide-react";
import { lazyWithReload } from "../../lazyWithReload";

/** Desk, like Board, loads when first shown; Town is the default view (#1479). */
export const Host = memo(
  lazyWithReload("world-desk", () =>
    import("../../world/DeskView").then((module) => ({
      default: module.DeskView,
    })),
  ),
);
export const id = "desk";
export const slot = "view";
export const order = 10;
export const label = "Desk";
export const Icon = LayoutDashboard;
export const reveal = true;
export const binOrigin = "desk";
export const greeting = true;
