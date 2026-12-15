import type { SharingState } from "../../../shared/sharingSetting";
import { settingControl } from "./settingControl";

/**
 * World's "Sharing" setting (share-world D16) for Settings and Integrations:
 * the published value, off before the World app provides it; changed only
 * by World command (world/worldCommands.ts `installSharingControl`).
 */
const sharing = settingControl<SharingState>("off");

export const provideSharingControl = sharing.provide;
export const sharingControl = sharing.control;
