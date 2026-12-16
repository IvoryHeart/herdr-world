import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContainerCoreConnectionProfile } from "./container-profile";
import { createHostDiscoverer } from "./host-discovery";
import {
  type HostProfile,
  hostForProfile,
  hostId,
  migrateHosts,
  validateHostProfile,
} from "./hosts";
import {
  CONNECTION_PROFILE_FILE_VERSION,
  ConnectionProfileStore,
  connectionRecoveryFingerprint,
  publicConnectionProfile,
  validateConnectionProfile,
  validateConnectionRegistry,
} from "./profiles";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

const stored: ContainerCoreConnectionProfile = {
  id: "share-docker-demo",
  label: "Shared container demo",
  type: "container",
  runtime: "herdr-core",
  container_engine: "docker",
  share_id: "demo",
  auto_connect: true,
};
const share = (patch: Record<string, unknown> = {}) => ({
  ...stored,
  ...patch,
});

const local = {
  id: "alpha",
  label: "Alpha",
  type: "local",
  control_socket_path: "/tmp/alpha.sock",
  client_socket_path: "/tmp/alpha-client.sock",
  auto_connect: true,
};

describe("a shared container's core profile", () => {
  test("keeps only its engine and share id", () => {
    expect(validateConnectionProfile(share())).toEqual(stored);
    expect(
      validateConnectionProfile(share({ container_engine: "podman" })),
    ).toMatchObject({ container_engine: "podman" });
  });

  test("keeps the access mode it started with, and a profile without one stays valid", () => {
    expect(
      validateConnectionProfile(share({ share_access: "per-person" })),
    ).toMatchObject({ share_access: "per-person" });
    expect(validateConnectionProfile(share())).not.toHaveProperty(
      "share_access",
    );
    for (const share_access of ["owner", "", "Shared-Account", 1, null])
      expect(() => validateConnectionProfile(share({ share_access }))).toThrow(
        "share_access must be shared-account or per-person",
      );
  });

  test("refuses an unknown engine and a share id that is not a plain slug", () => {
    for (const container_engine of ["lxc", "", "Docker", 1, undefined])
      expect(() =>
        validateConnectionProfile(share({ container_engine })),
      ).toThrow("container_engine must be docker or podman");
    for (const share_id of [
      "Demo",
      "-demo",
      "demo;rm",
      "demo share",
      "a".repeat(41),
      "",
      7,
    ])
      expect(() => validateConnectionProfile(share({ share_id }))).toThrow(
        "share_id must be lowercase",
      );
  });

  test("refuses every SSH option, socket path and core place: World derives them", () => {
    for (const extra of [
      { ssh_destination: "box@herdr-world-share-demo" },
      { ProxyCommand: "sh -c owned" },
      { ssh_options: ["-oProxyCommand=sh"] },
      { identity_file: "/home/example/.ssh/id_ed25519" },
      { remote_platform: "windows" },
      { core_session: "default" },
      { core_state_dir: "/workspace/state/herdr-core/default" },
      { container_name: "someone-else" },
    ])
      expect(() => validateConnectionProfile(share(extra))).toThrow(
        "unknown field",
      );
    expect(() =>
      validateConnectionProfile(share({ id: "startup-default" })),
    ).toThrow("reserved");
    expect(() =>
      validateConnectionProfile(share({ auto_connect: "yes" })),
    ).toThrow("auto_connect");
  });

  test("a recipient's profile names the share it was invited to, and an owner's never does", () => {
    const uid = "s-0123456789abcdefghijklmnop";
    const recipient = { share_role: "recipient", share_uid: uid };
    expect(validateConnectionProfile(share(recipient))).toEqual({
      ...stored,
      share_role: "recipient",
      share_uid: uid,
    });
    expect(
      validateConnectionProfile(share({ share_role: "owner" })),
    ).toMatchObject({ share_role: "owner" });
    for (const [patch, why] of [
      [{ share_role: "guest" }, "share_role must be owner or recipient"],
      [{ share_role: null }, "share_role must be owner or recipient"],
      [{ share_role: "recipient" }, "share_uid belongs to a recipient"],
      [{ share_uid: uid }, "share_uid belongs to a recipient"],
      [{ share_role: "owner", share_uid: uid }, "share_uid belongs"],
      [{ ...recipient, share_uid: "demo" }, "not a share's identity"],
    ] as const)
      expect(() => validateConnectionProfile(share(patch))).toThrow(why);
  });

  test("an owner's profile keeps the engine's id of its container; a recipient's or a malformed one is refused", () => {
    const id = "f".repeat(64);
    expect(validateConnectionProfile(share({ container_id: id }))).toEqual({
      ...stored,
      container_id: id,
    });
    for (const patch of [
      { container_id: "F".repeat(64) },
      { container_id: "abc" },
      { container_id: 12 },
      {
        container_id: id,
        share_role: "recipient",
        share_uid: "s-0123456789abcdefghijklmnop",
      },
    ])
      expect(() => validateConnectionProfile(share(patch))).toThrow(
        "container_id",
      );
  });

  test("a recipient's host is never the owner's container of the same name", () => {
    const uid = "s-0123456789abcdefghijklmnop";
    const recipient: ContainerCoreConnectionProfile = {
      ...stored,
      id: "shared-demo",
      share_role: "recipient",
      share_uid: uid,
    };
    const hosts = migrateHosts([stored, recipient]);
    expect(hosts.map(({ id }) => id)).toEqual([
      "host-share-docker-demo",
      `host-shared-${uid}`,
    ]);
    for (const host of hosts) expect(validateHostProfile(host)).toEqual(host);
    expect(() => validateHostProfile({ ...hosts[0], share_uid: uid })).toThrow(
      "host id must match its destination",
    );
    // Matched by the share's identity, whatever engine or name the sharer uses.
    const other = {
      ...recipient,
      container_engine: "podman" as const,
      share_id: "renamed",
    };
    expect(connectionRecoveryFingerprint(recipient)).toBe(
      connectionRecoveryFingerprint(other),
    );
    expect(connectionRecoveryFingerprint(recipient)).not.toBe(
      connectionRecoveryFingerprint(stored),
    );
  });

  test("a version 3 file still loads, and an unknown version is refused", () => {
    const file = (version: number) => ({
      version,
      default_connection_id: "alpha",
      profiles: [local, share()],
    });
    for (const version of [3, 4])
      expect(validateConnectionRegistry(file(version)).profiles).toEqual([
        local,
        stored,
      ] as never);
    expect(() => validateConnectionRegistry(file(5))).toThrow(
      "unsupported connection registry version",
    );
  });

  test("is saved and loaded with nothing derived written to the file", async () => {
    const root = mkdtempSync(join(tmpdir(), "share-profile-"));
    roots.push(root);
    const path = join(root, "connections.json");
    const store = new ConnectionProfileStore({ path });
    const registry = validateConnectionRegistry({
      version: 3,
      default_connection_id: "alpha",
      profiles: [local, share()],
    });
    await store.save(registry);
    await store.close();
    const written = JSON.parse(readFileSync(path, "utf8"));
    expect(written.profiles[1]).toEqual(stored);
    expect(new ConnectionProfileStore({ path }).load()?.profiles[1]).toEqual(
      stored,
    );
  });

  test("only a file with a shared container needs a World that knows them", async () => {
    const root = mkdtempSync(join(tmpdir(), "share-profile-"));
    roots.push(root);
    const path = join(root, "connections.json");
    const store = new ConnectionProfileStore({ path });
    const save = async (profiles: unknown[], hosts?: HostProfile[]) => {
      await store.save(
        validateConnectionRegistry({
          version: CONNECTION_PROFILE_FILE_VERSION,
          default_connection_id: "alpha",
          profiles,
          ...(hosts ? { hosts } : {}),
        }),
      );
      return JSON.parse(readFileSync(path, "utf8")).version;
    };
    const shared = migrateHosts([stored]);
    expect(await save([local])).toBe(3);
    expect(await save([local, share()])).toBe(4);
    expect(await save([local], shared)).toBe(4);
    expect(await save([local])).toBe(3);
    await store.close();
  });

  test("publishes its derived core place beside the stored fields", () => {
    const profile = validateConnectionProfile(share());
    expect(publicConnectionProfile(profile, false)).toEqual({
      ...stored,
      core_session: "default",
      core_state_dir: "/workspace/state/herdr-core/default",
      read_only: false,
    });
  });

  test("its recovery identity is the engine and share, apart from any other", () => {
    const docker = connectionRecoveryFingerprint(
      validateConnectionProfile(share()),
    );
    expect(
      connectionRecoveryFingerprint(
        validateConnectionProfile(share({ label: "Renamed" })),
      ),
    ).toBe(docker);
    for (const patch of [{ container_engine: "podman" }, { share_id: "other" }])
      expect(
        connectionRecoveryFingerprint(validateConnectionProfile(share(patch))),
      ).not.toBe(docker);
  });
});

describe("a shared container's host", () => {
  const profile = validateConnectionProfile(share());

  test("is a host of its own, named by engine and share", () => {
    expect(hostForProfile(profile)).toEqual({
      id: "host-share-docker-demo",
      label: "Shared container demo",
      type: "container",
      container_engine: "docker",
      share_id: "demo",
      auto_connect: true,
    });
    expect(hostId(profile)).not.toBe(
      hostId(validateConnectionProfile(share({ container_engine: "podman" }))),
    );
    const hosts = migrateHosts([validateConnectionProfile(local), profile]);
    expect(hosts.map((host) => host.id)).toEqual([
      "host-local",
      "host-share-docker-demo",
    ]);
  });

  test("is saved with its engine and share only; SSH settings and a mismatched id are refused", () => {
    const host = hostForProfile(profile);
    expect(validateHostProfile(host)).toEqual(host);
    expect(() =>
      validateHostProfile({ ...host, ssh_destination: "box@example.test" }),
    ).toThrow("cannot have SSH settings");
    expect(() => validateHostProfile({ ...host, share_id: "other" })).toThrow(
      "host id must match",
    );
    expect(() =>
      validateHostProfile({ ...host, container_engine: "lxc" }),
    ).toThrow("needs its engine and share id");
    expect(() =>
      validateHostProfile({
        id: "host-local",
        label: "This computer",
        type: "local",
        share_id: "demo",
        auto_connect: true,
      }),
    ).toThrow("only a container host");
  });

  test("is never probed: its one runtime is the core its share started", async () => {
    const probes: string[][] = [];
    const discover = createHostDiscoverer(undefined, async (argv) => {
      probes.push(argv);
      return { code: 0, stdout: "found\n", stderr: "" };
    });
    expect(await discover(hostForProfile(profile), [profile])).toEqual([
      { profile, version: null, kind: "herdr-core" },
    ]);
    expect(probes).toEqual([]);
  });
});
