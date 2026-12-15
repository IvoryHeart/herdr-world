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
  // The revoked shares older than the snapshot carries, kept in storage
  // (R2-B8): a page at a time, the most recently revoked first.
  declare(
    "rpc",
    "world.shares.revoked",
    object({ offset: Type.Optional(Type.Integer({ minimum: 0 })) }),
    result,
    "read",
    policies({ browser: "allow" }),
    ["world"],
    [],
  ),
];
