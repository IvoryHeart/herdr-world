import { Type } from "typebox";
import {
  declare,
  object,
  policies,
  result,
  text,
} from "../../verbs/declaration";

/**
 * Files shared with the owner (#1837). `share` copies files the verified
 * calling agent names into World's upload store; `share ls` lists that
 * agent's own. The owner's Share to Chat copies one file a send-file call
 * in that agent's transcript named, on this computer only.
 */
export const sharesVerbs = [
  declare(
    "cli",
    "share",
    object({}),
    result,
    "repeatable",
    policies({ cli_verified: "allow", cli_unverified: "allow" }),
    ["world"],
    [
      "verified caller on a local runtime (the command owner refuses others)",
      "named regular files, no symbolic link, within the upload limit",
    ],
  ),
  declare(
    "cli",
    "share ls",
    object({}),
    result,
    "read",
    policies({ cli_verified: "allow", cli_unverified: "allow" }),
    ["world"],
    ["verified caller (the command owner refuses others)"],
  ),
  declare(
    "rpc",
    "world.shares.adopt",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      pane_id: text,
      path: text,
    }),
    result,
    "repeatable",
    policies({ browser: "allow" }),
    ["world"],
    [
      "exact current connection generation on this computer",
      "a send-file call in that agent's transcript names the file",
    ],
  ),
];
