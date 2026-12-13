import {
  binActorLabel,
  type BinEntry,
  type BinOutcome,
} from "../../../../shared/bin";
import { clockTime } from "../pullRequestAttention";
import { binClockLabel, binEntryCloses, type WorldBin } from "./binStore";

/*
 * What every place that shows a held agent says of it (owner try 6, items
 * 15 and 16): its window, the toast, Needs you and the bin's tray read
 * these, so none words it its own way.
 */

/** When a held agent leaves, at `now`: "leaves in 1:15", "the bus is stopped" or "waiting for the bus". */
export function binLeaves(bin: WorldBin, entry: BinEntry, now: number) {
  const closes = binEntryCloses(bin, entry, now);
  return closes === "stopped"
    ? "the bus is stopped"
    : closes === null
      ? "waiting for the bus"
      : `leaves in ${binClockLabel(closes)}`;
}

/** "Put in from Mac, Safari." when World recorded who. */
export const binPutInBy = (entry: Pick<BinEntry, "by">) =>
  entry.by ? `Put in from ${binActorLabel(entry.by)}.` : null;

const NOT_CLOSED: Record<Exclude<BinOutcome["result"], "closed">, string> = {
  gone: "was not closed",
  refused: "was not closed",
  uncertain: "may have closed",
};

/**
 * What became of an agent the bus took, where it was and who put it there:
 * "FirstMate in Crew was closed by the bin at 04:21, put there by Mac,
 * Safari." (owner try 6, item 16).
 */
export function binOutcomeLine(outcome: BinOutcome) {
  const where = outcome.room ? ` in ${outcome.room}` : "";
  const when = outcome.at === undefined ? "" : ` at ${clockTime(outcome.at)}`;
  const by = outcome.by ? `put there by ${binActorLabel(outcome.by)}` : null;
  if (outcome.result === "closed")
    return `${outcome.label}${where} was closed by the bin${when}${by ? `, ${by}` : ""}.`;
  const detail = outcome.detail ? `: ${outcome.detail}` : "";
  return `${outcome.label}${where} ${NOT_CLOSED[outcome.result]}${detail}${by ? ` (${by})` : ""}`;
}
