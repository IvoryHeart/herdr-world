/**
 * The page of World's Settings for each place of its town, by the ID the
 * Settings registry gives it (web/src/settings/registry.ts). `herdr-world open
 * settings <place>` reads it, so a view outside the browser can lead there
 * without knowing World's settings. The places are the arrangement's
 * (townPlan.ts), with `hosts` for the hosts' buildings, and the town itself.
 */
export const PLACE_SETTINGS = {
  town: "town",
  hosts: "integrations.hosts",
  post: "notifications",
  center: "integrations.metrics",
  university: "agents.profiles",
  library: "memory.library",
  observatory: "integrations.agents",
  warehouse: "integrations.sources",
  shipyard: "integrations.sources",
  apartments: "town",
} as const;
export type SettingsPlace = keyof typeof PLACE_SETTINGS;
export const SETTINGS_PLACES = Object.keys(PLACE_SETTINGS) as SettingsPlace[];
