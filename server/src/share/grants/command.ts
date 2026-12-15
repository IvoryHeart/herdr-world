/**
 * The share commands as `world.command` carries them (openspec share-world,
 * D15). Each names what it changes and what the view showed:
 *
 * - `shares` / `create`: share one of this World's containers with a person;
 * - `shares` / `accept`: take up an invitation from a person, with or
 *   without one's own public SSH login key;
 * - `share` / `scopes`: change what the other person may do;
 * - `share` / `network`: change the container's outbound network, which
 *   stops it so it starts again with the new one;
 * - `share` / `revoke`: end it, and stop or remove the container;
 * - `share` / `login_key`: the recipient gives or replaces their login key;
 * - `share` / `leave`: the recipient gives the share up.
 */
import { type TProperties, Type } from "typebox";
import { Value } from "typebox/value";
import {
  SHARE_NETWORKS,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import {
  DRIVE_NEEDS_JOIN,
  drivesUnopened,
  isShareUid,
  parseLogin,
  parseScopes,
  SHARE_SCOPES,
  type ShareScope,
} from "../../../../shared/shareGrants";
import { parseLoginKey } from "../../containers/public-keys";
import { type Invite, parseInvite } from "../peer/protocol";

const exactly = <Fields extends TProperties>(fields: Fields) =>
  Type.Object(fields, { additionalProperties: false });
const id = Type.String({ minLength: 1, maxLength: 64 });
const login = Type.String({ minLength: 3, maxLength: 256 });
/** One OpenSSH public key line. */
const loginKey = Type.String({ minLength: 1, maxLength: 1_024 });
const scopes = Type.Array(
  Type.Union(SHARE_SCOPES.map((scope) => Type.Literal(scope))),
  { minItems: 1, maxItems: SHARE_SCOPES.length },
);
const allShares = exactly({ kind: Type.Literal("shares") });
const oneShare = exactly({ kind: Type.Literal("share"), uid: id });
/** The share's revision, as the view showed it. */
const shown = Type.String({ pattern: "^[1-9][0-9]{0,14}$" });
const network = Type.Union(SHARE_NETWORKS.map((each) => Type.Literal(each)));

/** The share commands' shapes, part of `world.command`'s declared input. */
export const shareCommandInputs = [
  exactly({
    id,
    entity: allShares,
    field: Type.Literal("create"),
    expected: Type.Literal(""),
    value: exactly({
      connection_id: Type.String({ minLength: 1, maxLength: 256 }),
      /** The runtime generation and container the view's target named. */
      generation: Type.Integer({
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
      }),
      container_id: Type.String({ minLength: 1, maxLength: 128 }),
      person: login,
      scopes,
      /** The container's network as the view showed it. */
      network,
    }),
  }),
  exactly({
    id,
    entity: allShares,
    field: Type.Literal("accept"),
    expected: Type.Literal(""),
    value: exactly({
      invite: Type.String({ minLength: 1, maxLength: 200 }),
      person: login,
      login_key: Type.Optional(loginKey),
    }),
  }),
  exactly({
    id,
    entity: oneShare,
    field: Type.Literal("scopes"),
    expected: shown,
    value: scopes,
  }),
  exactly({
    id,
    entity: oneShare,
    field: Type.Literal("revoke"),
    expected: shown,
    value: exactly({
      container: Type.Union([Type.Literal("archive"), Type.Literal("destroy")]),
      confirmed: Type.Optional(Type.Boolean()),
    }),
  }),
  exactly({
    id,
    entity: oneShare,
    field: Type.Literal("login_key"),
    expected: shown,
    value: loginKey,
  }),
  exactly({
    id,
    entity: oneShare,
    field: Type.Literal("leave"),
    expected: shown,
    value: Type.Literal(""),
  }),
  exactly({
    id,
    entity: oneShare,
    field: Type.Literal("network"),
    expected: shown,
    value: network,
  }),
] as const;

export type ShareCommand =
  | {
      id: string;
      field: "create";
      connectionId: string;
      generation: number;
      containerId: string;
      person: string;
      scopes: ShareScope[];
      network: ShareNetwork;
    }
  | {
      id: string;
      field: "accept";
      invite: Invite;
      person: string;
      loginKey: string | null;
    }
  | {
      id: string;
      field: "login_key";
      uid: string;
      revision: number;
      loginKey: string;
    }
  | { id: string; field: "leave"; uid: string; revision: number }
  | {
      id: string;
      field: "network";
      uid: string;
      revision: number;
      network: ShareNetwork;
    }
  | {
      id: string;
      field: "scopes";
      uid: string;
      revision: number;
      scopes: ShareScope[];
    }
  | {
      id: string;
      field: "revoke";
      uid: string;
      revision: number;
      container: "archive" | "destroy";
      confirmed: boolean;
    };

const invalid = (why: string): never => {
  throw new Error(why);
};
const person = (value: string) =>
  parseLogin(value) ??
  invalid("Name the person by their Tailscale login, like name@example.com.");
const scopesOf = (value: unknown): ShareScope[] => {
  const scopes = parseScopes(value) ?? invalid("Choose each permission once.");
  return drivesUnopened(scopes) ? invalid(DRIVE_NEEDS_JOIN) : scopes;
};

const publicKey = (value: string) =>
  parseLoginKey(value) ??
  invalid(
    "Paste one SSH public key line (ed25519 or ECDSA), such as the .pub file's.",
  );

/** Whether a `world.command` is about shares, whatever else it holds. */
function namesShares(params: unknown): boolean {
  const entity: unknown =
    params && typeof params === "object"
      ? Reflect.get(params, "entity")
      : undefined;
  const kind: unknown =
    entity && typeof entity === "object"
      ? Reflect.get(entity, "kind")
      : undefined;
  return kind === "shares" || kind === "share";
}

/** A share command, or null when the command is about something else. */
export function parseShareCommand(params: unknown): ShareCommand | null {
  if (!namesShares(params)) return null;
  const [create, accept, scopeChange, revoke, giveKey, leave, networkChange] =
    shareCommandInputs;
  if (Value.Check(create, params))
    return {
      id: params.id,
      field: "create",
      connectionId: params.value.connection_id,
      generation: params.value.generation,
      containerId: params.value.container_id,
      person: person(params.value.person),
      scopes: scopesOf(params.value.scopes),
      network: params.value.network,
    };
  if (Value.Check(accept, params))
    return {
      id: params.id,
      field: "accept",
      invite:
        parseInvite(params.value.invite) ??
        invalid("That isn't a share invitation; copy the whole of it."),
      person: person(params.value.person),
      loginKey:
        params.value.login_key === undefined
          ? null
          : publicKey(params.value.login_key),
    };
  if (Value.Check(scopeChange, params) && isShareUid(params.entity.uid))
    return {
      id: params.id,
      field: "scopes",
      uid: params.entity.uid,
      revision: Number(params.expected),
      scopes: scopesOf(params.value),
    };
  if (Value.Check(revoke, params) && isShareUid(params.entity.uid))
    return {
      id: params.id,
      field: "revoke",
      uid: params.entity.uid,
      revision: Number(params.expected),
      container: params.value.container,
      confirmed: params.value.confirmed === true,
    };
  if (Value.Check(giveKey, params) && isShareUid(params.entity.uid))
    return {
      id: params.id,
      field: "login_key",
      uid: params.entity.uid,
      revision: Number(params.expected),
      loginKey: publicKey(params.value),
    };
  if (Value.Check(networkChange, params) && isShareUid(params.entity.uid))
    return {
      id: params.id,
      field: "network",
      uid: params.entity.uid,
      revision: Number(params.expected),
      network: params.value,
    };
  if (Value.Check(leave, params) && isShareUid(params.entity.uid))
    return {
      id: params.id,
      field: "leave",
      uid: params.entity.uid,
      revision: Number(params.expected),
    };
  return invalid("That share command is not valid.");
}
