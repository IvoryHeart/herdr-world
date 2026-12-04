import { declare, object, policies, result } from "../../verbs/declaration";

/**
 * `herdr-world open` reads World and shows the owner one element; it never
 * changes one. A verified caller's open reaches the browser; an unverified
 * one only gets the link (the command owner decides, from the actor).
 */
export const openVerbs = [
  declare(
    "cli",
    "open",
    object({}),
    result,
    "read",
    policies({ cli_verified: "allow", cli_unverified: "allow" }),
    ["world"],
    ["current target and ownership checks in command owner"],
  ),
];
