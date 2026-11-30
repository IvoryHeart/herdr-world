import type { FeatureCli } from "../../cli-contract";

// Inert in production; tests also exercise this index without source files.
export const cli: readonly FeatureCli[] = [];
export const cliProbe = () => "cli-feature";
