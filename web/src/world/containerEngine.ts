import type { ContainerEngineId } from "../../../shared/containerEngine";
import { settingControl } from "./settingControl";

/**
 * World's "Container engine" setting (share-world D13) for the Settings
 * control: the published value, or null before a choice; changed only by
 * World command (world/worldCommands.ts `installContainerEngineControl`).
 */
const engine = settingControl<ContainerEngineId | null>(null);

export const provideContainerEngineControl = engine.provide;
export const containerEngineControl = engine.control;
