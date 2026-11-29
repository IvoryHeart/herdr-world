import type { ObservationMethod } from "./hello";

/** Optional typed writes; no native routing, file, machine or server control. */
export type CoreWriteMethod =
  | "terminal.run"
  | "terminal.kill"
  | "terminal.label"
  | "terminal.send"
  | "terminal.keys";

/** Optional for float shells: a core without them refuses only that. */
export const FLOAT_SHELL_METHODS = [
  "terminal.run",
  "terminal.attach",
  "terminal.kill",
] as const;

export type CoreMethod =
  | ObservationMethod
  | CoreWriteMethod
  | "terminal.wait"
  | "doc.get"
  | (typeof FLOAT_SHELL_METHODS)[number];
