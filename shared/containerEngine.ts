/**
 * The container engine the user chose for shared containers (openspec
 * share-world, D13): World's own setting in settings.json `ui`, changed only
 * by a setting `world.command`, published in `world.snapshot`'s
 * `ui_settings` and shown by every view. No value means no choice yet.
 */

export const CONTAINER_ENGINE_IDS = ["docker", "podman"] as const;
export type ContainerEngineId = (typeof CONTAINER_ENGINE_IDS)[number];

/** Each engine's display name, for every view and message. */
export const CONTAINER_ENGINE_LABELS: Record<ContainerEngineId, string> = {
  docker: "Docker",
  podman: "Podman",
};

/** The setting's key in the service's settings.json `ui`. */
export const CONTAINER_ENGINE_SETTING_KEY = "containerEngine";

export function parseContainerEngine(value: unknown): ContainerEngineId | null {
  return CONTAINER_ENGINE_IDS.find((id) => id === value) ?? null;
}
