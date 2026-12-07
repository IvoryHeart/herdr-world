import { Type } from "typebox";
import { CONTAINER_ENGINE_IDS } from "../../../../shared/containerEngine";
import { declare, object, policies, result } from "../../verbs/declaration";

/** Fixed bounds for what a person may ask of one shared container. */
export const CONTAINER_LIMIT_BOUNDS = {
  memoryMb: { min: 512, max: 16_384, default: 2_048 },
  cpus: { min: 0.5, max: 8, default: 2 },
  pids: { min: 64, max: 2_048, default: 512 },
} as const;

/** A share id is a short lowercase slug, safe in a container and volume name. */
export const SHARE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** Optional: without it the engine chosen in World's settings is used. */
const engine = Type.Optional(
  Type.Union(CONTAINER_ENGINE_IDS.map((id) => Type.Literal(id))),
);
const bounded = (kind: keyof typeof CONTAINER_LIMIT_BOUNDS) =>
  Type.Optional(
    (kind === "cpus" ? Type.Number : Type.Integer)({
      minimum: CONTAINER_LIMIT_BOUNDS[kind].min,
      maximum: CONTAINER_LIMIT_BOUNDS[kind].max,
    }),
  );
const name = Type.String({ minLength: 1, maxLength: 63 });

/** The person acted in the browser (`--user-action`); removal also needs `--yes`. */
const USER_ACTION = { field: "user_action", flag: "--user-action" } as const;
const CONFIRMED = { field: "confirmed", flag: "--yes" } as const;
const acknowledged = {
  user_action: Type.Optional(Type.Boolean()),
  confirmed: Type.Optional(Type.Boolean()),
};

type Acknowledgement = typeof USER_ACTION | typeof CONFIRMED;

const verb = (
  method: string,
  fields: Parameters<typeof object>[0],
  acknowledgements: readonly Acknowledgement[],
) =>
  declare(
    "rpc",
    method,
    object(acknowledgements.length ? { ...fields, ...acknowledged } : fields),
    result,
    acknowledgements.length ? "reconcilable" : "read",
    policies({ browser: acknowledgements.length ? "acknowledge" : "allow" }),
    ["world"],
    ["the container engine is the source of record"],
    acknowledgements,
  );

// Shared containers on this computer's own engine; browser only. Starting
// and stopping need the person's own action; removing also needs a yes.
export const containersVerbs = [
  verb("containers.list", { engine }, []),
  verb(
    "containers.start",
    {
      share_id: Type.String({ pattern: SHARE_ID.source }),
      engine,
      access: Type.Union([
        Type.Literal("shared-account"),
        Type.Literal("per-person"),
      ]),
      logins: Type.Array(Type.String({ minLength: 1, maxLength: 800 }), {
        minItems: 1,
        maxItems: 8,
      }),
      memory_mb: bounded("memoryMb"),
      cpus: bounded("cpus"),
      pids: bounded("pids"),
    },
    [USER_ACTION],
  ),
  verb("containers.stop", { engine, name }, [USER_ACTION]),
  verb("containers.destroy", { engine, name }, [USER_ACTION, CONFIRMED]),
];
