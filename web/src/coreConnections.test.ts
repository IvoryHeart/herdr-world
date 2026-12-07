import { describe, expect, test } from "bun:test";
import {
  coreConnectionPlace,
  coreConnectionStatus,
  coreProfilePayload,
  coreTerminalLabel,
  lingerCommand,
  parseCoreConnections,
} from "./coreConnections";

const item = (overrides: Record<string, unknown> = {}) => ({
  id: "box-core",
  label: "Box core",
  type: "local",
  runtime: "herdr-core",
  state: "ready",
  generation: 3,
  core_session: "default",
  core_state_dir: "",
  auto_connect: true,
  read_only: false,
  observation: {
    state: "live",
    reason: null,
    core: { id: "c0ffee", name: "example-host", version: "0.1.20", pid: 41 },
    observed_ms: 1,
    cursor: 9,
    terminals: [
      {
        address: "t1",
        name: "agent",
        state: "live",
        status: "working",
        program: "claude",
        remote: false,
      },
      {
        address: "t2",
        name: null,
        state: "finished",
        status: null,
        program: "sh",
        remote: false,
      },
    ],
    counts: { live: 1, finished: 1, remote: 0 },
    unknown_events: [],
  },
  ...overrides,
});

describe("herdr-core connections in the browser", () => {
  test("parses only herdr-core items and keeps their observation", () => {
    const parsed = parseCoreConnections([
      item(),
      { ...item(), runtime: "herdr" },
      null,
      "x",
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.observation?.terminals.map(coreTerminalLabel)).toEqual([
      "t1 agent · working",
      "t2 sh · ended",
    ]);
    const [windows, local] = parseCoreConnections([
      item({
        type: "ssh",
        ssh_destination: "dev@windows.example",
        remote_platform: "windows",
      }),
      item({ remote_platform: "windows" }),
    ]);
    expect(windows).toMatchObject({ remote_platform: "windows" });
    expect(local).not.toHaveProperty("remote_platform");
    expect(parseCoreConnections(undefined)).toEqual([]);
  });

  test("status reads live, stale while retrying, then not running", () => {
    const [live] = parseCoreConnections([item()]);
    expect(coreConnectionStatus(live!)).toBe(
      "Connected · herdr-core 0.1.20 · 1 live terminal",
    );
    const [stale] = parseCoreConnections([
      item({
        state: "reconnecting",
        observation: {
          ...item().observation,
          state: "stale",
          reason: "disconnected",
        },
      }),
    ]);
    expect(coreConnectionStatus(stale!)).toBe(
      "Stale · last saw 1 live terminal · retrying",
    );
    const [absent] = parseCoreConnections([
      item({ state: "reconnecting", observation: null }),
    ]);
    expect(coreConnectionStatus(absent!)).toBe("Not running · retrying");
    const [off] = parseCoreConnections([item({ state: "disconnected" })]);
    expect(coreConnectionStatus(off!)).toBe("Disconnected");
  });

  test("a host that stops programs at logout says so, with the one fix", () => {
    const stops = (value: unknown) =>
      parseCoreConnections([
        item({
          observation: { ...item().observation, stops_at_logout: value },
        }),
      ])[0]!;
    const warned = stops({ linger_user: "example" });
    expect(warned.observation?.stops_at_logout).toEqual({
      linger_user: "example",
    });
    expect(coreConnectionStatus(warned)).toBe(
      "Connected · herdr-core 0.1.20 · 1 live terminal · stops at logout",
    );
    expect(stops({ linger_user: "" }).observation?.stops_at_logout).toEqual({
      linger_user: null,
    });
    // Kept running, unknown or an older World: nothing to show.
    for (const value of [null, undefined, true, "yes"]) {
      const quiet = stops(value);
      expect(quiet.observation?.stops_at_logout).toBeNull();
      expect(coreConnectionStatus(quiet)).toBe(
        "Connected · herdr-core 0.1.20 · 1 live terminal",
      );
    }
  });

  test("the fix command quotes the account the way core does", () => {
    expect(lingerCommand("example.user-1_x")).toBe(
      "sudo loginctl enable-linger -- example.user-1_x",
    );
    expect(lingerCommand(null)).toBe("sudo loginctl enable-linger -- <user>");
    expect(lingerCommand("o'brien; rm -rf ~")).toBe(
      "sudo loginctl enable-linger -- 'o'\\''brien; rm -rf ~'",
    );
    expect(lingerCommand("DOMAIN\\user")).toBe(
      "sudo loginctl enable-linger -- 'DOMAIN\\user'",
    );
  });

  test("the add form builds a herdr-core profile and refuses bad input", () => {
    const base = {
      id: "wc",
      label: "Workstation core",
      where: "local" as const,
      sshDestination: "",
      session: "",
      stateDir: "",
      autoConnect: true,
    };
    expect(coreProfilePayload(base)).toEqual({
      id: "wc",
      label: "Workstation core",
      type: "local",
      runtime: "herdr-core",
      core_session: "default",
      core_state_dir: "",
      auto_connect: true,
    });
    expect(
      coreProfilePayload({
        ...base,
        where: "ssh",
        sshDestination: "dev@host.example",
      }),
    ).toMatchObject({
      type: "ssh",
      ssh_destination: "dev@host.example",
    });
    expect(() => coreProfilePayload({ ...base, where: "ssh" })).toThrow(
      "SSH destination",
    );
    expect(
      coreProfilePayload({
        ...base,
        where: "windows",
        sshDestination: "dev@windows.example",
        stateDir: String.raw`C:\Users\dev\state`,
      }),
    ).toEqual({
      id: "wc",
      label: "Workstation core",
      type: "ssh",
      runtime: "herdr-core",
      ssh_destination: "dev@windows.example",
      remote_platform: "windows",
      core_session: "default",
      core_state_dir: String.raw`C:\Users\dev\state`,
      auto_connect: true,
    });
    expect(() =>
      coreProfilePayload({
        ...base,
        where: "windows",
        sshDestination: "dev@windows.example",
        stateDir: "/home/dev/state",
      }),
    ).toThrow("Windows path");
    expect(() => coreProfilePayload({ ...base, where: "windows" })).toThrow(
      "SSH destination",
    );
    expect(() => coreProfilePayload({ ...base, session: "a;b" })).toThrow(
      "session",
    );
    expect(() => coreProfilePayload({ ...base, stateDir: "relative" })).toThrow(
      "absolute",
    );
  });
});

describe("a shared container's core connection", () => {
  const container = (overrides: Record<string, unknown> = {}) =>
    item({
      id: "share-docker-demo",
      label: "Shared container demo (Docker)",
      type: "container",
      container_engine: "docker",
      share_id: "demo",
      core_session: "pair-box",
      core_state_dir: "/home/example/.local/state/herdr-core",
      ...overrides,
    });

  test("is listed with its engine and share id and no SSH fields", () => {
    const [parsed] = parseCoreConnections([container()]);
    expect(parsed).toMatchObject({
      type: "container",
      container_engine: "docker",
      share_id: "demo",
      state: "ready",
    });
    expect(parsed).not.toHaveProperty("ssh_destination");
    expect(coreConnectionPlace(parsed!)).toBe("Docker container · share demo");
  });

  test("is dropped when the engine or share id is missing or unknown", () => {
    expect(
      parseCoreConnections([
        container({ container_engine: "lxc" }),
        container({ share_id: undefined }),
        container({ state: "paused" }),
      ]),
    ).toEqual([]);
  });
});
