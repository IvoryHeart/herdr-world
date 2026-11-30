import type { CliCommand } from "../cli/command";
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
  /** Existing command anchors retain help/completion and endpoint order. */
  before?: string;
  endpointBefore?: string;
  handlers: Readonly<Record<string, FeatureCliHandler>>;
};
