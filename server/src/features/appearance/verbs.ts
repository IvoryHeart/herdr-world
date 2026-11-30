import { declare, policies } from "../../verbs/declaration";
import { rpcInput, rpcOutput } from "../../verbs/rpc-contracts";

// A tab's name changes only through a World command (world-one-object 5.2).
export const appearanceVerbs = ["world.appearance.patch"].map((name) =>
  declare(
    "rpc",
    name,
    rpcInput(name),
    rpcOutput(name),
    "reconcilable",
    policies({ browser: "allow" }),
    ["world"],
    ["operation owner validation"],
  ),
);
