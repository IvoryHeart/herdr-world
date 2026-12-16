import { expect, test } from "bun:test";
import {
  deriveHostGrouping,
  endpointAnchors,
  type GroupingProfile,
  groupingHosts,
  hostEndpoints,
  parseHostGrouping,
} from "./hostGrouping";

const local = (
  id: string,
  details: Partial<GroupingProfile> = {},
): GroupingProfile => ({
  id,
  label: id,
  type: "local",
  control_socket_path: "/tmp/example-control.sock",
  client_socket_path: "/tmp/example-client.sock",
  ...details,
});
const remote = { type: "ssh", ssh_destination: "box.example.test" };
const core = (
  id: string,
  details: Partial<GroupingProfile> = {},
): GroupingProfile => ({
  id,
  label: id,
  type: "local",
  core_state_dir: "",
  core_session: "default",
  ...details,
});
const live = () => false;

test("hello and linked-machine aliases join destinations without splitting today's hosts or changing the first key", () => {
  const hosts = groupingHosts(
    [
      local("default", { is_default: true }),
      local("tui", { ...remote, label: "A box" }),
    ],
    [
      core("core", { ...remote, observation: { core: { id: "machine-1" } } }),
      core("linked", {
        type: "ssh",
        ssh_destination: "second.example.test",
        core_id: "machine-1",
      }),
    ],
  );
  const published = deriveHostGrouping(hosts, "runtime", live);
  expect(published.hosts.map((one) => one.key)).toEqual([
    "local",
    "ssh:box.example.test",
  ]);
  expect(published.hosts[1]!.aliases).toEqual(["machine-1"]);
  expect(
    published.hosts[1]!.members.map((one) => one.connection_id).sort(),
  ).toEqual(["core", "linked", "tui"]);
  expect(
    published.groups
      .filter((one) => one.host !== "local")
      .every((one) => one.host === "ssh:box.example.test"),
  ).toBe(true);
  expect(parseHostGrouping(published)).toEqual(published);
});

test("Herdr TUI connections first, then cores; a core ID the TUI lists stays the TUI's", () => {
  const hosts = groupingHosts(
    [local("tui"), local("box", remote), local("old", { type: undefined })],
    [core("tui"), core("local-core"), core("box-core", remote)],
  );
  expect(
    hosts.map(({ id, runtime, machine }) => [id, runtime, machine]),
  ).toEqual([
    ["tui", "herdr", "local"],
    ["box", "herdr", "ssh:box.example.test"],
    ["old", "herdr", "connection:old"],
    ["local-core", "herdr-core", "local"],
    ["box-core", "herdr-core", "ssh:box.example.test"],
  ]);
});

test("one group per machine holding each runtime, or one per runtime, in World's order", () => {
  const hosts = groupingHosts(
    [local("box", remote), local("tui", { label: "Studio", is_default: true })],
    [core("local-core"), core("box-core", remote)],
  );
  const byMachine = deriveHostGrouping(hosts, "machine", live);
  expect(byMachine.grouping).toBe("machine");
  expect(
    byMachine.groups.map((group) => [
      group.key,
      group.label,
      group.members.map((member) => member.connection_id),
    ]),
  ).toEqual([
    ["local", "Studio", ["tui", "local-core"]],
    ["ssh:box.example.test", "box", ["box", "box-core"]],
  ]);
  const byRuntime = deriveHostGrouping(hosts, "runtime", live);
  // The startup default first, then by name: the order World lists hosts in.
  expect(byRuntime.groups.map((group) => group.key)).toEqual([
    "runtime:tui",
    "runtime:box",
    "runtime:box-core",
    "runtime:local-core",
  ]);
  expect(byRuntime.groups[3]!.members).toEqual([
    { connection_id: "local-core", runtime: "herdr-core", label: "local-core" },
  ]);
  // Each building names the machine it stands on; the machines (hosts)
  // stay the same whatever the setting.
  expect(byRuntime.groups.map((group) => group.host)).toEqual([
    "local",
    "ssh:box.example.test",
    "ssh:box.example.test",
    "local",
  ]);
  expect(byRuntime.hosts).toEqual(byMachine.hosts);
  expect(byMachine.groups).toEqual(
    byMachine.hosts.map((host) => ({ ...host, host: host.key })),
  );
});

test("a missing or unknown setting groups by machine", () => {
  const hosts = groupingHosts([local("tui")]);
  expect(deriveHostGrouping(hosts, undefined, live).grouping).toBe("machine");
  expect(deriveHostGrouping(hosts, "galaxy", live).grouping).toBe("machine");
});

test("duplicate endpoints: one anchor from profiles alone, a live view shown while it is stale", () => {
  const hosts = groupingHosts([
    local("startup-default", { read_only: true }),
    local("saved"),
    local("other", { client_socket_path: "/tmp/other-client.sock" }),
    local("ssh-a", {
      ...remote,
      remote_control_socket_path: "/tmp/c.sock",
      remote_client_socket_path: "/tmp/k.sock",
    }),
    local("ssh-b", {
      ...remote,
      remote_control_socket_path: "/tmp/c.sock",
      remote_client_socket_path: "/tmp/k.sock",
    }),
    local("ssh-other", {
      ssh_destination: "two.example.test",
      type: "ssh",
      remote_control_socket_path: "/tmp/c.sock",
      remote_client_socket_path: "/tmp/k.sock",
    }),
  ]);
  // The first writable view anchors; the read-only default does not.
  expect(hostEndpoints(hosts, live)).toEqual([
    { views: ["startup-default", "saved"], anchor: "saved", shown: "saved" },
    { views: ["ssh-a", "ssh-b"], anchor: "ssh-a", shown: "ssh-a" },
  ]);
  // The anchor goes stale: the live view is shown, the anchor is kept.
  const stale = new Set(["saved", "ssh-a", "ssh-b"]);
  expect(hostEndpoints(hosts, (id) => stale.has(id))).toEqual([
    {
      views: ["startup-default", "saved"],
      anchor: "saved",
      shown: "startup-default",
    },
    // Every view stale: the anchor stays shown.
    { views: ["ssh-a", "ssh-b"], anchor: "ssh-a", shown: "ssh-a" },
  ]);
  // It reconnects: shown again.
  expect(hostEndpoints(hosts, live)[0]!.shown).toBe("saved");
});

test("two core profiles of one session are one endpoint; another session is apart", () => {
  const hosts = groupingHosts(
    [],
    [core("a"), core("b"), core("c", { core_session: "other" })],
  );
  expect(hostEndpoints(hosts, live)).toEqual([
    { views: ["a", "b"], anchor: "a", shown: "a" },
  ]);
});

test("endpoint anchors map each non-anchor view, once per publication", () => {
  const grouping = deriveHostGrouping(
    groupingHosts([local("default", { read_only: true }), local("saved")]),
    "machine",
    live,
  );
  const anchors = endpointAnchors(grouping);
  expect([...anchors]).toEqual([["default", "saved"]]);
  expect(endpointAnchors(grouping)).toBe(anchors);
  expect(endpointAnchors(undefined).size).toBe(0);
});

test("a published grouping parses back; malformed entries are dropped and lists bounded", () => {
  const grouping = deriveHostGrouping(
    groupingHosts([local("default"), local("saved")], [core("core")]),
    "runtime",
    live,
  );
  expect(parseHostGrouping(JSON.parse(JSON.stringify(grouping)))).toEqual(
    grouping,
  );
  expect(parseHostGrouping(null)).toBeNull();
  expect(
    parseHostGrouping({
      grouping: "galaxy",
      hosts: [],
      groups: [],
      endpoints: [],
    }),
  ).toBeNull();
  // Without the host level (an older publication) there is nothing to show.
  expect(
    parseHostGrouping({ grouping: "machine", groups: [], endpoints: [] }),
  ).toBeNull();
  const many = Array.from({ length: 600 }, (_, i) => ({
    key: `k${i}`,
    label: "",
    members: [{ connection_id: `c${i}`, runtime: "herdr", label: "" }],
  }));
  const ok = {
    key: "ok",
    label: "ok",
    members: [{ connection_id: "b", runtime: "herdr", label: "b" }],
  };
  expect(
    parseHostGrouping({
      grouping: "machine",
      hosts: [
        { key: "local", label: "x", members: [{ connection_id: "a" }] },
        ok,
        ...many,
      ],
      groups: [
        { ...ok, host: "ok" },
        // A building on no published host, or on none at all.
        { ...ok, key: "lost", host: "local" },
        { ...ok, key: "bare" },
      ],
      endpoints: [
        { views: ["a"], anchor: "a", shown: "a" },
        { views: ["a", "b"], anchor: "c", shown: "a" },
        { views: ["a", "b"], anchor: "b", shown: "a" },
      ],
    }),
  ).toMatchObject({
    hosts: expect.arrayContaining([
      { key: "ok", label: "ok", members: [expect.anything()] },
    ]),
    groups: [
      { key: "ok", label: "ok", host: "ok", members: [expect.anything()] },
    ],
    endpoints: [{ views: ["a", "b"], anchor: "b", shown: "a" }],
  });
  const parsed = parseHostGrouping({
    grouping: "machine",
    hosts: many,
    groups: many.map((group) => ({ ...group, host: group.key })),
    endpoints: [],
  });
  expect(parsed?.hosts.length).toBe(512);
  expect(parsed?.groups.length).toBe(512);
});

test("a group is named and ordered after the runtime standing for its endpoint", () => {
  const grouping = deriveHostGrouping(
    groupingHosts([
      local("startup", { label: "Studio", read_only: true, is_default: true }),
      local("saved", { label: "Saved profile" }),
      local("box", { ...remote, label: "Box" }),
    ]),
    "machine",
    live,
  );
  expect(grouping.groups.map(({ key, label }) => [key, label])).toEqual([
    ["ssh:box.example.test", "Box"],
    ["local", "Saved profile"],
  ]);
  // Members stay in World's order: the startup default first.
  expect(grouping.groups[1]!.members.map((each) => each.label)).toEqual([
    "Studio",
    "Saved profile",
  ]);
});

test("the replica keeps a machine group of every profile plus the startup default", () => {
  const profiles = Array.from({ length: 65 }, (_, index) =>
    local(`p${index}`, { client_socket_path: `/tmp/example-${index}.sock` }),
  );
  const grouping = deriveHostGrouping(groupingHosts(profiles), "machine", live);
  const parsed = parseHostGrouping(JSON.parse(JSON.stringify(grouping)));
  expect(parsed?.groups).toHaveLength(1);
  expect(parsed?.groups[0]!.members).toHaveLength(65);
});

const container = (
  id: string,
  details: Partial<GroupingProfile> = {},
): GroupingProfile => ({
  id,
  label: id,
  type: "container",
  container_engine: "podman",
  share_id: "demo",
  ...details,
});

test("only a shared container's host publishes a share: this World owns it, with its access mode", () => {
  const published = deriveHostGrouping(
    groupingHosts(
      [local("default", { is_default: true }), local("tui", remote)],
      [
        core("core"),
        core("ssh-core", remote),
        container("box", { share_access: "per-person" }),
        container("old-box", { share_id: "older" }),
      ],
    ),
    "machine",
    live,
  );
  const shares = Object.fromEntries(
    published.hosts.map((host) => [host.key, host.share]),
  );
  expect(shares).toEqual({
    local: undefined,
    "ssh:box.example.test": undefined,
    "connection:box": {
      shareId: "demo",
      role: "owner",
      access: "per-person",
      engine: "podman",
    },
    // Saved before the access mode was kept: the one mode that could start.
    "connection:old-box": {
      shareId: "older",
      role: "owner",
      access: "shared-account",
      engine: "podman",
    },
  });
  // Its building says the same under either setting.
  const byRuntime = deriveHostGrouping(
    groupingHosts([], [container("box")]),
    "runtime",
    live,
  );
  expect(byRuntime.groups[0]!.share?.shareId).toBe("demo");
});

test("shared containers are endpoints of their own, and a recipient's host says so", () => {
  const uid = "s-0123456789abcdefghijklmnop";
  const grouping = deriveHostGrouping(
    groupingHosts(
      [],
      [
        container("box"),
        container("other", { share_id: "other" }),
        container("theirs", { share_role: "recipient", share_uid: uid }),
      ],
    ),
    null,
    () => false,
  );
  expect(grouping.endpoints).toEqual([]);
  expect(grouping.hosts.map(({ share }) => share?.role)).toEqual([
    "owner",
    "owner",
    "recipient",
  ]);
});

test("a container profile missing its engine or share id is no share", () => {
  const published = deriveHostGrouping(
    groupingHosts([], [container("a", { share_id: undefined })]),
    "machine",
    live,
  );
  expect(published.hosts[0]!.share).toBeUndefined();
});

test("a published share parses back; a malformed one is dropped and its host kept", () => {
  const published = deriveHostGrouping(
    groupingHosts([], [container("box")]),
    "machine",
    live,
  );
  expect(parseHostGrouping(JSON.parse(JSON.stringify(published)))).toEqual(
    published,
  );
  const broken = JSON.parse(JSON.stringify(published));
  broken.hosts[0].share.role = "admin";
  broken.groups[0].share = "yes";
  const parsed = parseHostGrouping(broken)!;
  expect(parsed.hosts).toHaveLength(1);
  expect(parsed.hosts[0]!.share).toBeUndefined();
  expect(parsed.groups[0]!.share).toBeUndefined();
});
