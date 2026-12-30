import { declare, object, policies, result } from "../../verbs/declaration";

/** `herdr-world pulls` reads World's GitHub source; it never changes GitHub. */
export const pullsVerbs = [
  declare(
    "cli",
    "pulls",
    object({}),
    result,
    "read",
    policies({ cli_verified: "allow", cli_unverified: "allow" }),
    ["world"],
    ["World's GitHub source switch and sign-in"],
  ),
];
