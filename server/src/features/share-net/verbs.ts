import { Type } from "typebox";
import { declare, object, policies, result } from "../../verbs/declaration";

/** Installing downloads a native library, so the caller says yes to it. */
const CONFIRMED = { field: "confirmed", flag: "--yes" } as const;

// The direct-connection library (share-world D18): its status is published
// in `world.snapshot`; Settings installs it through `world.command`, the CLI
// through these.
export const shareNetVerbs = [
  declare(
    "cli",
    "share-net status",
    object({}),
    result,
    "read",
    policies({ cli_verified: "allow", cli_unverified: "allow" }),
    ["world"],
    [],
  ),
  declare(
    "cli",
    "share-net install",
    object({ confirmed: Type.Optional(Type.Boolean()) }),
    result,
    "reconcilable",
    policies({ cli_verified: "acknowledge", cli_unverified: "acknowledge" }),
    ["world"],
    ["sharing is on", "this computer has a build of the library"],
    [CONFIRMED],
  ),
];
