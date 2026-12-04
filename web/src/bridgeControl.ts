import type { ConnectionLifecycleState } from "./api";
import type { DeskReadKind } from "../../shared/deskAcquisition";

export interface BridgeControlMsg {
  type:
    | "pause_connection"
    | "world_invalidated"
    | "world_watchlist_changed"
    | "world_desk_changed"
    | "world_board_changed"
    | "world_bin_changed"
    | "world_apartments_changed"
    | "world_ledger_changed"
    | "world_ask_delivery_changed"
    | "world_profiles_changed"
    | "agent_conversation_changed"
    // The focus session (#1131, server/src/world/focus.ts).
    | "world_focus_changed"
    | "world_connections_changed"
    | "world_desk_reads"
    // The Code view's installed IDEs or their servers changed.
    | "world_ide_changed"
    // A published Sources fact changed by time alone (a bay's detail expired).
    | "world_sources_changed"
    // World's float shell on herdr-core (server/src/rpc/float.ts).
    | "float_output"
    | "float_closed"
    // `herdr-world open` (#1383): show this page one element (shared/worldOpen.ts).
    | "world_open";
  /** Answer delivery revisions belong to one service lifetime. */
  incarnation?: string;
  kind?: DeskReadKind;
  session?: string | null;
  trigger?: string | null;
  result?: unknown;
  error?: string;
  failures?: number;
  agents?: unknown;
  connection_state?: ConnectionLifecycleState;
  reason?: string;
  pane_id?: string;
  connection_id?: string;
  connection_generation?: number;
  revision?: number;
  /** world_ledger_changed: a question was asked or answered. */
  asks?: boolean;
  /** world_open: the resolved element; validated before use. */
  target?: unknown;
  /** float_*: the float shell stream; its output is base64 `data`. */
  stream?: string;
  data?: string;
  /** float_closed: whether the shell itself ended, not only this view. */
  ended?: boolean;
}
