import { isLocalCoreAddress } from "../../../shared/coreAddress";
import type { CoreTerminalRecord } from "./observation-types";
import { isRecord } from "./hello";
import { CoreProtocolError } from "./wire";

/** Scrollback lines a watch asks for with its first paint (main screen only). */
const WATCH_HISTORY_LINES = 500;

/** A watch core cannot serve as an observer that announces its grid. */
export class CoreWatchRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoreWatchRefusedError";
  }
}

/**
 * The watch's attach: an observer that never types, resizes or takes
 * focus, asking core to announce its grid before every paint. `cols`
 * and `rows` are required by core and ignored for observers; World passes
 * the grid it last saw so nothing it sends names a size of its own.
 */
export function watchAttachParams(
  address: string,
  grid: { cols: number; rows: number },
) {
  return {
    terminal: localAddress(address),
    observe: true,
    resize_notifications: true,
    cols: grid.cols,
    rows: grid.rows,
    history: WATCH_HISTORY_LINES,
  };
}

/**
 * Accepts an attach reply only when core confirmed resize notifications for
 * the whole path: without them the first paint could arrive for a grid World
 * does not know, so the watch is refused rather than guessed.
 */
export function acceptWatchReply(reply: unknown): {
  channel: number;
  terminal: CoreTerminalRecord;
} {
  if (
    !isRecord(reply) ||
    typeof reply.channel !== "number" ||
    !Number.isSafeInteger(reply.channel) ||
    reply.channel <= 0 ||
    !isRecord(reply.terminal)
  )
    throw new CoreProtocolError("attach reply is invalid");
  if (reply.resize_notifications !== true)
    throw new CoreWatchRefusedError(
      "this core cannot tell World the terminal's size, so World does not show it",
    );
  return {
    channel: reply.channel,
    terminal: reply.terminal as CoreTerminalRecord,
  };
}

/**
 * Direct connections address only this core's own terminals (`tN`). Linked
 * machine (`m/tN`), parent and child forms route elsewhere and are refused.
 */
export function localAddress(address: string): string {
  if (!isLocalCoreAddress(address))
    throw new CoreProtocolError(`not a local terminal address: ${address}`);
  return address;
}

/** A terminal's columns or rows as core reported them, else `fallback`. */
export function cellCount(value: unknown, fallback: number): number {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 0xffff
    ? value
    : fallback;
}
