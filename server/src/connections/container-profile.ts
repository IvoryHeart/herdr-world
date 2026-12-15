/**
 * herdr-core in a shared container on this computer's engine (openspec
 * share-world, D1 and D11): the one core profile type whose place World
 * derives instead of storing it.
 */
import {
  type ContainerEngineId,
  parseContainerEngine,
} from "../../../shared/containerEngine";
import {
  parseShareAccess,
  parseShareRole,
  type ShareAccess,
  type ShareRole,
} from "../../../shared/hostShare";
import { isShareUid } from "../../../shared/shareGrants";
import {
  isShareId,
  PAIR_BOX,
  RECIPIENT_UNREACHABLE,
} from "../containers/share-container";
import {
  assertExactKeys,
  type CoreProfileCommon,
  validateLabel,
} from "./profile-fields";
import type { CoreConnectionProfile } from "./profiles";
import { validateConnectionId } from "./protocol";
import { STARTUP_DEFAULT_CONNECTION_ID } from "./types";

/**
 * A share container's core profile. It keeps only the engine and the share id: the
 * container name, the login command, the SSH options and the core's place
 * are derived by World (`containers/share-container.ts`), never stored.
 */
export type ContainerCoreConnectionProfile = CoreProfileCommon & {
  type: "container";
  container_engine: ContainerEngineId;
  share_id: string;
  /**
   * The access mode the container was started with (the same value as its
   * `herdr-world.access` label). Absent in a profile saved before it was
   * kept: that was a shared account, the only mode that could start.
   */
  share_access?: ShareAccess;
  /** This World's part in the share; absent means it started the container. */
  share_role?: ShareRole;
  /**
   * The share's identity in both Worlds, kept only by a recipient: it is how
   * the recipient names a container it can't see. The owner's World finds
   * its container through its own share record.
   */
  share_uid?: string;
  /**
   * The engine's id of the container this host was added for (this World's
   * own containers only). Commands reach that container by it, never by a
   * name another container may have taken since. Absent in a profile saved
   * before it was kept; World adds it when the container next starts.
   */
  container_id?: string;
};

const CONTAINER_ID = /^[0-9a-f]{12,64}$/;

/**
 * The identity of a share another person made, or null for this World's own
 * container. A recipient's container is on the sharer's computer, and one
 * here with the same name is another: it is reached by this identity through
 * the sharer's World and never through this computer's engine.
 */
export function recipientShare(
  profile: Pick<ContainerCoreConnectionProfile, "share_role" | "share_uid">,
): string | null {
  if (profile.share_role !== "recipient") return null;
  if (!profile.share_uid) throw new Error(RECIPIENT_UNREACHABLE);
  return profile.share_uid;
}

/** Where a core keeps its session: stored for a host, derived for a share container. */
export function coreSessionPlace(profile: CoreConnectionProfile): {
  session: string;
  stateDir: string;
} {
  return profile.type === "container"
    ? { session: PAIR_BOX.coreSession, stateDir: PAIR_BOX.coreStateDir }
    : { session: profile.core_session, stateDir: profile.core_state_dir };
}

/**
 * A share container's core profile: its engine and share id and nothing
 * else. Any SSH field, socket path or core place is refused, because World
 * derives them and never stores an SSH option.
 */
export function validateContainerCoreProfile(
  value: Record<string, unknown>,
): ContainerCoreConnectionProfile {
  assertExactKeys(
    value,
    [
      "id",
      "label",
      "type",
      "runtime",
      "container_engine",
      "share_id",
      "auto_connect",
    ],
    "connection profile",
    ["share_access", "share_role", "share_uid", "container_id"],
  );
  const id = validateConnectionId(value.id);
  if (id === STARTUP_DEFAULT_CONNECTION_ID)
    throw new Error(`${STARTUP_DEFAULT_CONNECTION_ID} is reserved`);
  if (value.runtime !== "herdr-core") throw new Error("invalid runtime");
  const engine = parseContainerEngine(value.container_engine);
  if (!engine) throw new Error("container_engine must be docker or podman");
  if (!isShareId(value.share_id))
    throw new Error(
      "share_id must be lowercase letters, digits and dashes (at most 40)",
    );
  const access =
    value.share_access === undefined
      ? undefined
      : parseShareAccess(value.share_access);
  if (access === null)
    throw new Error("share_access must be shared-account or per-person");
  const role =
    value.share_role === undefined
      ? undefined
      : parseShareRole(value.share_role);
  if (role === null) throw new Error("share_role must be owner or recipient");
  const uid = value.share_uid;
  if (uid !== undefined && !isShareUid(uid))
    throw new Error("share_uid is not a share's identity");
  if ((role === "recipient") !== (uid !== undefined))
    throw new Error("share_uid belongs to a recipient's profile, and only it");
  if (typeof value.auto_connect !== "boolean")
    throw new Error("auto_connect must be a boolean");
  const containerId = value.container_id;
  if (
    containerId !== undefined &&
    (typeof containerId !== "string" ||
      !CONTAINER_ID.test(containerId) ||
      role === "recipient")
  )
    throw new Error(
      "container_id must be an engine's id of this World's own container",
    );
  return {
    id,
    label: validateLabel(value.label),
    type: "container",
    runtime: "herdr-core",
    container_engine: engine,
    share_id: value.share_id,
    ...(access ? { share_access: access } : {}),
    ...(role ? { share_role: role } : {}),
    ...(uid !== undefined ? { share_uid: uid } : {}),
    ...(typeof containerId === "string" ? { container_id: containerId } : {}),
    auto_connect: value.auto_connect,
  };
}

/**
 * Refuses a container profile that arrives from a browser or the CLI. A
 * share container's host profile is added only by the containers feature
 * (`world.containers.start`), after the engine lists a container carrying
 * the share's label; a profile made by hand could name any share id and
 * make World log in to a container it never started.
 */
export function refuseHandMadeContainerProfile(value: unknown): void {
  if (
    typeof value === "object" &&
    value !== null &&
    Reflect.get(value, "type") === "container"
  )
    throw new Error(
      "A shared container is added by starting it in Integrations, Containers, not as a connection.",
    );
}
