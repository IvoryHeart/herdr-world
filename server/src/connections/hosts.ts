import { createHash } from "node:crypto";
import { validateSshDestination } from "../terminal/ssh-command";
import type { ConnectionProfile } from "./profiles";
import { isCoreProfile } from "./profiles";
import { validateConnectionId } from "./protocol";
import { parseContainerEngine } from "../../../shared/containerEngine";
import { isShareUid } from "../../../shared/shareGrants";
import { isShareId } from "../containers/share-container";

export type {
  HostTarget,
  HostDiscoveryRecord,
  HostProfile,
  HostRuntime,
  WorldHost,
} from "../../../shared/hosts";
import type {
  HostTarget,
  HostDiscoveryRecord,
  HostProfile,
} from "../../../shared/hosts";

export function hostId(target: HostTarget): string {
  if (target.type === "local") return "host-local";
  if (target.type === "container") {
    const engine = parseContainerEngine(target.container_engine);
    if (!engine || !isShareId(target.share_id))
      throw new Error("a container host needs its engine and share id");
    // Never the id of a container here with the same engine and name.
    if (target.share_uid !== undefined)
      return `host-shared-${target.share_uid}`;
    return `host-share-${engine}-${target.share_id}`;
  }
  return `host-${createHash("sha256").update(validateSshDestination(target.ssh_destination)).digest("hex").slice(0, 24)}`;
}

/** The host a profile's runtime runs on: only its place, no runtime setting. */
function hostTargetOf(profile: ConnectionProfile): HostTarget {
  if (profile.type === "container")
    return {
      type: "container",
      container_engine: profile.container_engine,
      share_id: profile.share_id,
      ...(profile.share_uid ? { share_uid: profile.share_uid } : {}),
    };
  if (profile.type === "local") return { type: "local" };
  return {
    type: "ssh",
    ...(profile.ssh_destination
      ? { ssh_destination: profile.ssh_destination }
      : {}),
    ...(profile.remote_platform
      ? { remote_platform: profile.remote_platform }
      : {}),
  };
}

function hostLabel(target: HostTarget): string {
  if (target.type === "local") return "This computer";
  if (target.type === "container")
    return `Shared container ${target.share_id ?? ""}`.trim();
  return (target.ssh_destination ?? "").slice(0, 80);
}

export function runtimeKind(profile: ConnectionProfile): string {
  return isCoreProfile(profile) ? "herdr-core" : "herdr";
}

export function hostForProfile(profile: ConnectionProfile): HostProfile {
  const target = hostTargetOf(profile);
  return {
    ...target,
    id: hostId(target),
    label: hostLabel(target),
    auto_connect: profile.auto_connect,
  };
}

/** Pure migration: group ownership without renaming a single runtime resource. */
export function migrateHosts(
  profiles: readonly ConnectionProfile[],
  saved: readonly HostProfile[] = [],
): HostProfile[] {
  const hosts = new Map(saved.map((host) => [host.id, structuredClone(host)]));
  for (const profile of profiles) {
    const host = hostForProfile(profile);
    const existing = hosts.get(host.id);
    if (!existing) hosts.set(host.id, host);
    else if (!saved.some((entry) => entry.id === host.id)) {
      if (host.remote_platform) existing.remote_platform = host.remote_platform;
    }
  }
  // Existing per-runtime settings remain authoritative after migration. Empty
  // hosts have no profiles yet, so retain their saved onboarding policy.
  for (const host of hosts.values()) {
    const members = profiles.filter((profile) => hostId(profile) === host.id);
    if (members.length)
      host.auto_connect = members.some((profile) => profile.auto_connect);
  }
  return [...hosts.values()];
}

/** A shared container is a host only while World has its connection. */
export const withoutEmptyContainers = (
  hosts: HostProfile[] | undefined,
  profiles: readonly HostTarget[],
): HostProfile[] | undefined =>
  hosts?.filter(
    ({ id, type }) =>
      type !== "container" ||
      profiles.some((profile) => hostId(profile) === id),
  );

export function forgetHostRuntime(
  hosts: HostProfile[] | undefined,
  connectionId: string,
): HostProfile[] | undefined {
  return hosts?.map((host) => ({
    ...host,
    ...(host.discovered
      ? {
          discovered: host.discovered.filter(
            (runtime) => runtime.connection_id !== connectionId,
          ),
        }
      : {}),
  }));
}

function containerHostTarget(
  engine: unknown,
  shareId: unknown,
  uid: unknown,
): HostTarget {
  const container_engine = parseContainerEngine(engine);
  if (!container_engine || !isShareId(shareId))
    throw new Error("a container host needs its engine and share id");
  if (uid !== undefined && !isShareUid(uid))
    throw new Error("invalid share identity");
  return {
    type: "container",
    container_engine,
    share_id: shareId,
    ...(uid !== undefined ? { share_uid: uid } : {}),
  };
}

export function validateHostProfile(value: unknown): HostProfile {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("host must be an object");
  const input = value as Record<string, unknown>;
  const allowed = new Set([
    "id",
    "label",
    "type",
    "ssh_destination",
    "remote_platform",
    "container_engine",
    "share_id",
    "share_uid",
    "auto_connect",
    "discovered",
    "preview_fixture",
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key)))
    throw new Error("unknown host field");
  if (
    input.type !== "local" &&
    input.type !== "ssh" &&
    input.type !== "container"
  )
    throw new Error("invalid host type");
  if (
    input.type !== "container" &&
    (input.container_engine !== undefined ||
      input.share_id !== undefined ||
      input.share_uid !== undefined)
  )
    throw new Error("only a container host names an engine and share");
  if (
    input.type === "container" &&
    (input.ssh_destination !== undefined || input.remote_platform !== undefined)
  )
    throw new Error("a container host cannot have SSH settings");
  const target: HostTarget =
    input.type === "ssh"
      ? {
          type: "ssh",
          ssh_destination: validateSshDestination(input.ssh_destination),
        }
      : input.type === "container"
        ? containerHostTarget(
            input.container_engine,
            input.share_id,
            input.share_uid,
          )
        : { type: "local" };
  if (
    input.type === "local" &&
    (input.ssh_destination !== undefined || input.remote_platform !== undefined)
  )
    throw new Error("local host cannot have SSH settings");
  if (
    input.remote_platform !== undefined &&
    input.remote_platform !== "windows"
  )
    throw new Error("invalid remote_platform");
  if (input.id !== hostId(target))
    throw new Error("host id must match its destination");
  if (
    typeof input.label !== "string" ||
    !input.label.trim() ||
    input.label.trim() !== input.label ||
    input.label.length > 80 ||
    /[\u0000-\u001f\u007f-\u009f]/.test(input.label)
  )
    throw new Error("invalid host label");
  if (typeof input.auto_connect !== "boolean")
    throw new Error("auto_connect must be a boolean");
  if (
    input.preview_fixture !== undefined &&
    (input.preview_fixture !== "empty" ||
      target.ssh_destination !== "runtime-fixture.example" ||
      input.auto_connect !== false)
  )
    throw new Error(
      "preview fixture requires runtime-fixture.example with auto-connect disabled",
    );
  let discovered: HostDiscoveryRecord[] | undefined;
  if (input.discovered !== undefined) {
    if (!Array.isArray(input.discovered) || input.discovered.length > 64)
      throw new Error("invalid host discovery records");
    const ids = new Set<string>();
    discovered = input.discovered.map((record) => {
      if (
        !record ||
        typeof record !== "object" ||
        Object.keys(record).some(
          (key) =>
            !["connection_id", "kind", "version", "present"].includes(key),
        )
      )
        throw new Error("invalid host discovery record");
      const id = validateConnectionId(record.connection_id);
      if (
        record.kind !== undefined &&
        (typeof record.kind !== "string" ||
          !/^[a-z][a-z0-9-]{0,63}$/.test(record.kind))
      )
        throw new Error("invalid runtime kind");
      if (
        ids.has(id) ||
        typeof record.present !== "boolean" ||
        !(
          record.version === null ||
          (typeof record.version === "string" &&
            record.version.length <= 80 &&
            !/[\u0000-\u001f\u007f-\u009f]/.test(record.version))
        )
      )
        throw new Error("invalid host discovery record");
      ids.add(id);
      return {
        connection_id: id,
        version: record.version,
        present: record.present,
        ...(record.kind ? { kind: record.kind } : {}),
      };
    });
  }
  return {
    ...target,
    id: input.id,
    label: input.label,
    auto_connect: input.auto_connect,
    ...(input.remote_platform ? { remote_platform: "windows" } : {}),
    ...(discovered ? { discovered } : {}),
    ...(input.preview_fixture ? { preview_fixture: "empty" } : {}),
  };
}
