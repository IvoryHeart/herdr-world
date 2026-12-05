import "./world.settings";
import { memo } from "react";
import { Globe } from "lucide-react";
import { isMobileLayout } from "../../layoutPreferences";
import { lazyWithReload } from "../../lazyWithReload";
import { islesHardwareGl } from "../../world/isles/probe";

/**
 * The World view (world-view design D1): World as a 3D archipelago. Its
 * gate (the WebGL2 probe, loading and failure states) loads when the view
 * is first shown, and loads the three.js scene only when the probe passes.
 */
export const Host = memo(
  lazyWithReload("world-isles-gate", () =>
    import("../../world/isles/IslesGate").then((module) => ({
      default: module.IslesGate,
    })),
  ),
);
export const id = "world";
export const slot = "view";
/** Before Town in the switcher and the view list. */
export const order = -10;
export const label = "World";
export const Icon = Globe;
export const spatial = true;
/** An agent put in the bin here is reported as put in from the World view. */
export const binOrigin = "world";
/** The phone reaches it by address only (design D14). */
export const phone = false;
/**
 * The desktop default (design D13): the root, unknown paths and invalid
 * views open the World view on the desktop layout when this browser has
 * hardware WebGL2; Town otherwise, and always on phones. The probe is the
 * gate's own, so it runs once per load and never loads three.js.
 */
export const opensFirst = () => !isMobileLayout() && islesHardwareGl();
