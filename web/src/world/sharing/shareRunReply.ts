/**
 * The reply of a launch (`world.launch`, server/src/rpc/world-launch.ts),
 * read into a typed value without casts; a reply of another shape is refused
 * with a plain sentence.
 */
import { fields, ReplyError, text } from "./replyReading";

const STATUSES = ["sent", "started", "uncertain", "failed"] as const;
type LaunchStatus = (typeof STATUSES)[number];

export type RunOutcome = {
  status: LaunchStatus;
  /** The service's own sentence, when it has one. */
  message?: string;
  /** What the start left out, and why. */
  note?: string;
  /** The terminal the run started in. */
  terminalId?: string;
};

const statusOf = (value: unknown): LaunchStatus => {
  const status = STATUSES.find((each) => each === value);
  if (!status) throw new ReplyError();
  return status;
};

export function parseRunOutcome(reply: unknown): RunOutcome {
  const body = fields(reply);
  return {
    status: statusOf(body.status),
    ...(body.message === undefined ? {} : { message: text(body.message) }),
    ...(body.note === undefined ? {} : { note: text(body.note) }),
    ...(body.terminal_id === undefined
      ? {}
      : { terminalId: text(body.terminal_id) }),
  };
}
