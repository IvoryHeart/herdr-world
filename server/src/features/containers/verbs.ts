import { Type } from "typebox";
import { CONTAINER_ENGINE_IDS } from "../../../../shared/containerEngine";
import {
  CONTAINER_LIMIT_BOUNDS,
  SHARE_ID,
  SHARE_NETWORKS,
} from "../../../../shared/containerShare";
import { COPY_IN_ITEMS } from "../../share/copy-in-items";
import {
  PULL_EXPECTED,
  PULL_ITEM,
  PUSH_EXPECTED,
  PUSH_ITEM,
} from "../../share/share-update-items";
import { declare, object, policies, result } from "../../verbs/declaration";

/**
 * The engine the person saw. Every change names it: World never resolves its
 * current default for a call, which another window may have changed (R3-12).
 */
const engine = Type.Union(CONTAINER_ENGINE_IDS.map((id) => Type.Literal(id)));
const bounded = (kind: keyof typeof CONTAINER_LIMIT_BOUNDS) =>
  Type.Optional(
    (kind === "cpus" ? Type.Number : Type.Integer)({
      minimum: CONTAINER_LIMIT_BOUNDS[kind].min,
      maximum: CONTAINER_LIMIT_BOUNDS[kind].max,
    }),
  );
const name = Type.String({ minLength: 1, maxLength: 63 });
/**
 * The engine's full id of the container the person saw, as World publishes
 * it; a container made again under the name since is refused (R2-B3).
 */
const id = Type.String({ pattern: "^[0-9a-f]{64}$" });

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
  verb("world.containers.list", { engine: Type.Optional(engine) }, []),
  verb(
    "world.containers.start",
    {
      share_id: Type.String({ pattern: SHARE_ID.source }),
      engine,
      access: Type.Union([
        Type.Literal("shared-account"),
        Type.Literal("per-person"),
      ]),
      // Extra keys only; World's own login key goes in by itself.
      logins: Type.Optional(
        Type.Array(Type.String({ minLength: 1, maxLength: 800 }), {
          minItems: 0,
          maxItems: 8,
        }),
      ),
      memory_mb: bounded("memoryMb"),
      cpus: bounded("cpus"),
      pids: bounded("pids"),
      // Outbound network; without it, none (D11).
      network: Type.Optional(
        Type.Union(SHARE_NETWORKS.map((network) => Type.Literal(network))),
      ),
    },
    [USER_ACTION],
  ),
  // A stopped container, unchanged: same container, same keys and limits.
  verb("world.containers.start_again", { engine, name, id }, [USER_ACTION]),
  // The shared container's image, built on this computer's engine from the
  // recipe World carries; one build at a time, answered when it has ended.
  verb("world.containers.build_image", { engine }, [USER_ACTION]),
  verb("world.containers.build_cancel", {}, [USER_ACTION]),
  verb("world.containers.stop", { engine, name, id }, [USER_ACTION]),
  verb("world.containers.destroy", { engine, name, id }, [
    USER_ACTION,
    CONFIRMED,
  ]),
  // Copy chosen repository branches and files in, once, each scanned first.
  verb("world.containers.copy_in", { engine, name, id, items: COPY_IN_ITEMS }, [
    USER_ACTION,
  ]),
  // After the copy, update one shared item by hand from either side: a
  // preview shows the change and changes nothing; the apply carries the
  // preview's values back and also needs a yes.
  verb("world.containers.push_preview", { engine, name, id, item: PUSH_ITEM }, [
    USER_ACTION,
  ]),
  verb(
    "world.containers.push",
    { engine, name, id, item: PUSH_ITEM, expected: PUSH_EXPECTED },
    [USER_ACTION, CONFIRMED],
  ),
  verb("world.containers.pull_preview", { engine, name, id, item: PULL_ITEM }, [
    USER_ACTION,
  ]),
  verb(
    "world.containers.pull",
    { engine, name, id, item: PULL_ITEM, expected: PULL_EXPECTED },
    [USER_ACTION, CONFIRMED],
  ),
];
