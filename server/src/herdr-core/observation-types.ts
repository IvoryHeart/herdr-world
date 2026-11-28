/** Responses and event lines from the core observation protocol. */
export type CoreServerStatus = {
  core: { id: string; name: string };
  version: string;
  pid: number;
  uptime_ms: number;
  live: number;
  finished: number;
};

export type CoreTerminalRecord = Record<string, unknown> & {
  address: string;
  labels: Record<string, string>;
  argv: string[];
  state: string;
};

export type CoreEventLine =
  | {
      method: "event";
      params: {
        seq: number;
        type: string;
        terminal?: string;
        machine?: string;
        data: unknown;
      };
    }
  | { method: "heartbeat"; params: { seq: number } }
  | {
      method: "missed";
      params: { seq: number; terminals: CoreTerminalRecord[] };
    };
