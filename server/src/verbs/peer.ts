/**
 * Every call another person's World may make (openspec share-world, task
 * 4.2), on a channel of its own: a peer request can name only these, and no
 * verb of any other channel is reachable from it. `remote_world` asks on its
 * own; `remote_person` is the other person deciding something in their World.
 * Each also needs a live grant, and the scope its handler names.
 */
import { Type } from "typebox";
import { SHARE_NETWORKS } from "../../../shared/containerShare";
import { PEER_LIMITS } from "../share/peer/protocol";
import { declare, policies, result } from "./declaration";

/** Unlike the older verbs, a peer's body holds exactly what is declared. */
const exactly = (fields: Parameters<typeof Type.Object>[0]) =>
  Type.Object(fields, { additionalProperties: false });
const askId = Type.String({ minLength: 1, maxLength: 200 });
/** The sharer's revision of the share a question was listed under. */
const terms = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });

const LIVE_GRANT =
  "the verified endpoint id the share is pinned to, and a live grant at this generation";
/** Who a World says its person is; checked further by the call. */
const member = exactly({
  world: Type.String({ minLength: 8, maxLength: 64 }),
  name: Type.String({ minLength: 1, maxLength: 256 }),
});

export const peerVerbs = [
  declare(
    "peer",
    "share.join",
    exactly({
      /** The invitation's one-time secret: 32 bytes in base32. */
      secret: Type.String({ pattern: "^[a-z2-7]{52}$" }),
      member,
      login_key: Type.Optional(Type.String({ minLength: 1, maxLength: 512 })),
      // The network the invitation showed the person: joined only as that.
      network: Type.Optional(
        Type.Union(SHARE_NETWORKS.map((network) => Type.Literal(network))),
      ),
    }),
    result,
    "reconcilable",
    policies({ remote_person: "allow" }),
    [],
    [
      "an unused invitation of this share, not out of date, whose secret it holds",
    ],
  ),
  declare(
    "peer",
    "share.accept",
    exactly({
      member,
      login_key: Type.Optional(Type.String({ minLength: 1, maxLength: 512 })),
    }),
    result,
    "reconcilable",
    policies({ remote_person: "allow" }),
    [],
    [LIVE_GRANT],
  ),
  declare(
    "peer",
    "share.state",
    exactly({}),
    result,
    "read",
    policies({ remote_world: "allow" }),
    [],
    [`${LIVE_GRANT}, or the World waiting to be allowed in`],
  ),
  declare(
    "peer",
    "share.leave",
    exactly({}),
    result,
    "reconcilable",
    policies({ remote_person: "allow" }),
    [],
    [LIVE_GRANT],
  ),
  declare(
    "peer",
    "share.login",
    exactly({}),
    result,
    "reconcilable",
    policies({ remote_world: "allow" }),
    ["join"],
    [LIVE_GRANT, "the login key accepted with the share"],
  ),
  declare(
    "peer",
    "asks.list",
    exactly({
      /** Where the page starts: the time and id of the last one read. */
      after: Type.Optional(
        Type.String({ pattern: "^\\d{1,15}:[a-z0-9][a-z0-9_-]{0,63}$" }),
      ),
    }),
    result,
    "read",
    policies({ remote_world: "allow" }),
    ["ask"],
    [LIVE_GRANT],
  ),
  declare(
    "peer",
    "asks.answer",
    exactly({
      id: askId,
      terms,
      answer: Type.String({
        minLength: 1,
        maxLength: PEER_LIMITS.answerCharacters,
      }),
    }),
    result,
    "reconcilable",
    policies({ remote_person: "allow" }),
    ["ask"],
    [LIVE_GRANT],
  ),
  declare(
    "peer",
    "asks.dismiss",
    exactly({ id: askId, terms }),
    result,
    "reconcilable",
    policies({ remote_person: "allow" }),
    ["ask"],
    [LIVE_GRANT],
  ),
] as const;
