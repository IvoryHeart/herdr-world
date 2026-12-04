import { type ClipboardSelectionType } from "@xterm/addon-clipboard";

export const SYSTEM_CLIPBOARD = "c" as ClipboardSelectionType;

export const CLIPBOARD_READ_TIMEOUT_MS = 2000;
export const TERMINAL_EVICTION_WINDOW_MS = 60_000;
export const TERMINAL_EVICTION_MAX_RETRIES = 3;
export const TERMINAL_TOUCH_TAP_SLOP_PX = 8;
// A switch that resolves within this window shows no spinner at all, which
// reads as an instant switch instead of a flash of loading chrome. Set well
// above the round trip a local attach actually takes: a spinner that appears
// and leaves again is more distracting than a terminal that stays briefly
// blank, and a switch is still perceived as immediate far past this point.
export const TERMINAL_LOADING_SPINNER_DELAY_MS = 500;
