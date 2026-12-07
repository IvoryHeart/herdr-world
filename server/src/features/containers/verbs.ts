import { Type } from "typebox";
import { declare, object, policies, result } from "../../verbs/declaration";

/** Fixed bounds for what a person may ask of one shared container. */
export const CONTAINER_LIMIT_BOUNDS = {
  memoryMb: { min: 512, max: 16_384, default: 2_048 },
  cpus: { min: 0.5, max: 8, default: 2 },
  pids: { min: 64, max: 2_048, default: 512 },
} as const;

/** A share id is a short lowercase slug, safe in a container and volume name. */
export const SHARE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const engine = Type.Union([Type.Literal("docker"), Type.Literal("podman")]);
const bounded = (kind: keyof typeof CONTAINER_LIMIT_BOUNDS) =>
  Type.Optional(
    Type.Number({
      minimum: CONTAINER_LIMIT_BOUNDS[kind].min,
      maximum: CONTAINER_LIMIT_BOUNDS[kind].max,
    }),
  );
const name = Type.String({ minLength: 1, maxLength: 63 });

const verb = (
  method: string,
  input: ReturnType<typeof object>,
  policy: "allow" | "confirm",
  recovery: "read" | "reconcilable",
) =>
  declare(
    "rpc",
    method,
    input,
    result,
    recovery,
    policies({ browser: policy }),
    ["world"],
    ["the container engine is the source of record"],
  );

// Shared containers on this computer's own engine; browser only. Starting,
// stopping and removing need the owner's browser confirmation.
export const containersVerbs = [
  verb(
    "containers.list",
    object({ engine: Type.Optional(engine) }),
    "allow",
    "read",
  ),
  verb(
    "containers.start",
    object({
      share_id: Type.String({ pattern: SHARE_ID.source }),
      engine,
      access: Type.Union([
        Type.Literal("shared-account"),
        Type.Literal("per-person"),
      ]),
      people: Type.Optional(
        Type.Array(Type.String({ minLength: 1, maxLength: 32 }), {
          minItems: 1,
          maxItems: 8,
        }),
      ),
      memory_mb: bounded("memoryMb"),
      cpus: bounded("cpus"),
      pids: bounded("pids"),
    }),
    "confirm",
    "reconcilable",
  ),
  verb("containers.stop", object({ engine, name }), "confirm", "reconcilable"),
  verb(
    "containers.destroy",
    object({ engine, name }),
    "confirm",
    "reconcilable",
  ),
];
