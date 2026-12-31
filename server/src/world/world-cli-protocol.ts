import { BOARD_ELEMENT_CLI_COMMANDS } from "./world-cli-elements";
import { GROUP_CLI_COMMANDS } from "./world-cli-groups";
import type { CliActor } from "./world-ledger";
import type { Evidence } from "../verbs/types";
import type { CliErrorCode } from "./world-cli-errors";
import { featureCli, insertCliEntries } from "../features/cli-catalog";

export type WorldCliRequest = {
  command: string;
  params?: Record<string, unknown>;
  /** What the caller claims: its HERDR_PANE_ID. */
  caller?: {
    pane_id?: unknown;
    core_terminal_id?: unknown;
    core_terminal?: unknown;
  };
};

export type WorldCliResponse = (
  | { ok: true; actor: CliActor; result: unknown }
  | {
      ok: false;
      code: CliErrorCode;
      error: string;
      actor?: CliActor;
      result?: unknown;
    }
) & {
  recorded?: boolean;
  command_evidence?: Evidence;
  retrying?: boolean;
  /**
   * The owner alert's outcome. `available: false`: no Herdr connection can
   * show an alert (herdr-core only), so World's Needs you is the only place
   * the question appears; that is not a delivery failure.
   */
  notified?: { shown: boolean; reason: string; available?: false } | null;
};

/** The commands the endpoint accepts, as the CLI spells them. */
const LEGACY_WORLD_CLI_COMMANDS = [
  ...GROUP_CLI_COMMANDS,
  "agent move",
  "pane move",
  "board show",
  "whoami",
  "ls",
  "harnesses",
  "history",
  "undo",
  ...BOARD_ELEMENT_CLI_COMMANDS,
  "board card move",
  "board card pin",
  "board card unpin",
  "board card group",
  "board card ungroup",
  "colour set",
  "colour reset",
  "town desk move",
  "ask",
  "ask ls",
  "ask get",
  "ask acknowledge",
  "ask answer",
  "ask withdraw",
  "result",
  "result ls",
  "spawned-by",
] as const;
export const WORLD_CLI_COMMANDS = insertCliEntries<string>(
  LEGACY_WORLD_CLI_COMMANDS,
  featureCli.map((entry) => ({
    before: entry.endpointBefore,
    values: Object.keys(entry.handlers),
  })),
  (name) => name,
);
export type LegacyWorldCliCommand = (typeof LEGACY_WORLD_CLI_COMMANDS)[number];
export type WorldCliCommand = LegacyWorldCliCommand | (string & {});
