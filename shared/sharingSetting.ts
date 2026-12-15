/**
 * Whether this World shares containers with other people (openspec
 * share-world, D16): World's own setting in settings.json `ui`, off until the
 * owner turns it on, changed only by a setting `world.command`, published in
 * `world.snapshot`'s `ui_settings` and shown by every view. While it is off,
 * no view lists the container engines, and World refuses to invite, accept
 * an invitation or start a shared container.
 */

const SHARING_STATES = ["off", "on"] as const;
export type SharingState = (typeof SHARING_STATES)[number];

/** The setting's key in the service's settings.json `ui`. */
export const SHARING_SETTING_KEY = "sharing";

export function parseSharing(value: unknown): SharingState | null {
  return SHARING_STATES.find((state) => state === value) ?? null;
}

/** Whether a published `ui` holds sharing on; no value is off. */
export const sharingOn = (ui: Record<string, unknown> | undefined) =>
  parseSharing(ui?.[SHARING_SETTING_KEY]) === "on";

/** Why World refused, for every view and the CLI. */
export const SHARING_OFF =
  "Sharing is off. Turn it on in Integrations, Containers.";
