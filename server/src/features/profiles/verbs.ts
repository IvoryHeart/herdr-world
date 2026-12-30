import { declare, object, policies, result } from "../../verbs/declaration";

/** `herdr-world profiles` reads the saved agents; it never changes one. */
export const profilesVerbs = [
  declare(
    "cli",
    "profiles",
    object({}),
    result,
    "read",
    policies({ cli_verified: "allow", cli_unverified: "allow" }),
    ["world"],
    ["World's saved agents"],
  ),
];
