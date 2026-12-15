import { Type } from "typebox";
import { declare, object, policies, result } from "../../verbs/declaration";

export const sharingVerbs = [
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
