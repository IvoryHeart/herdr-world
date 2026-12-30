import type * as Fs from "node:fs/promises";
import type {
  ContextObservation,
  createUsageProjection,
  LimitObservation,
  NumericUsageRow,
} from "./projection";
import type { UsageLogReach, UsageState } from "../../../shared/usage";
import type { AccountLimitRead, UsageAccountHarness } from "./account";

/** The collector's input, ports, cache and numeric result (collector.ts). */
export type HostUsage = {
  rows: (NumericUsageRow & {
    harness: string;
    session_key: string;
    file_keys: string[];
    partial: boolean;
  })[];
  sources: {
    harness: string;
    state: UsageState;
    /** How far back this read reached, when the harness has a log root. */
    logs?: UsageLogReach;
  }[];
  truncated: boolean;
  /** The newest subscription-limit observation per harness on this host. */
  limits?: (LimitObservation & { harness: string; folder?: UsageFolderRef })[];
  /** Each session's latest context size, newest first. */
  contexts?: (ContextObservation & {
    harness: string;
    session_key: string;
    file_keys: string[];
  })[];
  /** Private, hashed title-prefix resolutions; never exposed by World usage. */
  title_matches?: { prefix_key: string; session_key: string }[];
  /**
   * Account reads made this time (only for `options.accounts`): each
   * harness's limits read through its own login, numbers only.
   */
  accounts?: (AccountLimitRead & { folder?: UsageFolderRef })[];
};
export type UsageFolderRef = { key: string; label: string };
export type FolderOptions = {
  agentRoots?: Record<string, string[]>;
  hostId?: string;
};
export type CollectorOptions = FolderOptions & {
  now: number;
  /** Exact paths resolved by this runtime, never supplied by the browser. */
  files?: { harness: string; path: string }[];
  codex_prefixes?: string[];
  /** Harnesses whose limits to read through their own login this time. */
  accounts?: UsageAccountHarness[];
};
export type UsageFolder = {
  path: string;
  default: boolean;
  key: string;
  label: string;
  parts: readonly string[];
};
export type CollectorPorts = {
  folders?(
    options: FolderOptions,
  ): Promise<Record<string, UsageFolder[]>> | Record<string, UsageFolder[]>;
  fs: typeof Fs;
  home: string;
  env: Record<string, string | undefined>;
  join(...parts: string[]): string;
  resolve?(path: string): string;
  hash(value: string): string;
  clock?(): number;
  /** Fingerprint parsed JSONL bytes in flight when seeking costs a remote read. */
  streamSamples?: boolean;
  decompress?(value: Uint8Array): Uint8Array | Promise<Uint8Array>;
  /**
   * Called once with the resolved log roots before they are walked: a
   * remote host lists each root in one command (host-fs.ts).
   */
  prepare?(roots: string[]): Promise<void>;
  /**
   * False on a remote host: its limits come from the account read and the
   * logs, never the status line tap's cache file (#1734).
   */
  statusLine?: boolean;
  /** account.ts on this host: one harness's limits through its own login. */
  account?(
    harness: UsageAccountHarness,
    root: string,
    now: number,
    isDefault?: boolean,
  ): Promise<AccountLimitRead>;
};
export type CollectorCache = {
  files: Map<
    string,
    {
      path: string;
      harness: string;
      size: number;
      mtime: number;
      identity: string;
      offset: number;
      complete: boolean;
      partial: boolean;
      skip: boolean;
      session: string;
      known: boolean;
      model: string;
      prefixes: string[];
      head: string;
      tail: string;
      verified_day: number;
    }
  >;
  sessions: Map<
    string,
    {
      harness: string;
      reader: ReturnType<typeof createUsageProjection>;
      files: Set<string>;
    }
  >;
  bytes?: number;
  maxEntries?: number;
  maxBytes?: number;
};
