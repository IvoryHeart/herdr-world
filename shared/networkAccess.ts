/**
 * "Let devices on my network connect" as World keeps it (openspec
 * world-easy-sign-in). The stored switch is World's own fact in the owner-only
 * sign-in store; World publishes it in `world.snapshot` as `network_access`
 * and changes it only through a setting `world.command`, which World records
 * in its change history. Every browser and the CLI read the one published
 * value; no view keeps its own.
 */

export const NETWORK_ACCESS_SETTING_KEY = "networkAccess";

/** The switch as World publishes it. */
export type PublishedNetworkAccess = {
  /** The switch is shown: a World started by hand on this computer. */
  offered: boolean;
  /** Other devices on the network can open this World now. */
  on: boolean;
};

/** A setting command's value for the switch, or null when it is not one. */
export function parseNetworkAccessSetting(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** The published switch, or null when the snapshot carries none. */
export function parseNetworkAccess(
  value: unknown,
): PublishedNetworkAccess | null {
  if (!value || typeof value !== "object") return null;
  const { offered, on } = value as Record<string, unknown>;
  return typeof offered === "boolean" && typeof on === "boolean"
    ? { offered, on }
    : null;
}
