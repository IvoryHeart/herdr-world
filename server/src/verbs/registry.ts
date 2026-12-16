import { Type } from "typebox";
import { serverFeatures } from "../features/catalog";
import { cliVerbs } from "./cli";
import { effectVerbs } from "./effects";
import { peerVerbs } from "./peer";
import { declare, object, policies, result, text } from "./declaration";
import { rpcVerbs } from "./rpc";
import type { Verb } from "./types";

const sourceVerbs = (["merge", "close", "ready"] as const).map((action) =>
  declare(
    "source",
    `github.pull-request.${action}`,
    object({ key: text, verb: Type.Literal(action) }),
    result,
    "reconcilable",
    policies({ browser: "confirm" }),
    ["github"],
    [
      "fresh browser confirmation",
      "current forge state and reviewed merge head",
    ],
  ),
);

// A person's harness token for shared runs: set or clear, browser only.
const harnessTokenVerbs = (["set", "clear"] as const).map((action) =>
  declare(
    "source",
    `harness-token.${action}`,
    object({
      harness: text,
      token: Type.Optional(Type.Union([Type.String(), Type.Null()])),
      kind: Type.Optional(Type.String()),
    }),
    result,
    "keyed",
    policies({ browser: "allow" }),
    ["world"],
    ["token validated before it is stored"],
  ),
);

/** Service-owned registry. Adapters never register or override actor policy. */
export const VERBS: readonly Verb[] = Object.freeze([
  ...rpcVerbs,
  ...serverFeatures.flatMap((feature) => feature.verbs),
  ...cliVerbs,
  ...sourceVerbs,
  ...harnessTokenVerbs,
  ...effectVerbs,
  ...peerVerbs,
]);
const index = new Map(
  VERBS.map((verb) => [`${verb.channel}:${verb.name}`, verb]),
);
if (index.size !== VERBS.length) throw new Error("duplicate registered verb");

export const registeredVerb = (channel: Verb["channel"], name: string) =>
  index.get(`${channel}:${name}`);
