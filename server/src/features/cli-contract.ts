import type { CliCommand, CliContext } from "../cli/command";
import type { CliActor } from "../world/world-ledger";
import type { FeatureKey } from "./contract";

export type FeatureApis = <T>(key: FeatureKey<T>) => T;
export type FeatureCliHandler = (context: {
  params: Record<string, unknown>;
  actor: CliActor;
  get: FeatureApis;
  /** Pass through to the feature API before each new effect. */
  recheck(): void;
}) => unknown | Promise<unknown>;

export type FeatureCli = {
  command: CliCommand;
  /** Optional adapters for commands using the common World agent transport. */
  agent?: {
    parse(args: string[]): {
      command: string;
      params: Record<string, unknown>;
      json?: boolean;
      /** Print the human form even when standard output is not a terminal. */
      plain?: boolean;
    };
    local?(args: string[], context: CliContext): Promise<number | undefined>;
    fixture?(params: Record<string, unknown>): Promise<unknown>;
    human?(result: unknown): string;
  };
  /** Existing command anchors retain help/completion and endpoint order. */
  before?: string;
  endpointBefore?: string;
  handlers: Readonly<Record<string, FeatureCliHandler>>;
};
