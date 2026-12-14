import { Type } from "typebox";
import { SHARE_UID } from "../../../../shared/shareGrants";
import { declare, object, policies, result } from "../../verbs/declaration";

// The invitation of a share not yet accepted, for the sharer to send again.
// Sharing itself is changed only through `world.command`.
export const sharingVerbs = [
  declare(
    "rpc",
    "world.shares.invite",
    object({ uid: Type.String({ pattern: SHARE_UID.source }) }),
    result,
    "read",
    policies({ browser: "allow" }),
    ["world"],
    ["the share is this World's own and still only offered"],
  ),
];
