import { describe, expect, test } from "bun:test";
import { NO_DISK_LIMIT_NOTE } from "../../../shared/containerShare";
import {
  buildRunCommand,
  describeHardening,
  type RunSpecContext,
  RunSpecError,
  type ShareRunSpec,
} from "./run-spec";

const ctx: RunSpecContext = {
  homeDir: "/home/example",
  bindAllowList: ["/srv/shared"],
};

function spec(over: Partial<ShareRunSpec> = {}): ShareRunSpec {
  return {
    engine: "docker",
    name: "herdr-share-0001",
    image: "registry.example/pair-box:1",
    hostname: "pair-box",
    shareId: "share-0001",
    labels: { "example.owner": "pat" },
    workdir: "/workspace",
    mounts: [
      {
        kind: "volume",
        volume: "share-0001-workspace",
        target: "/workspace",
        writable: true,
      },
    ],
    users: { access: "shared-account", user: "pair" },
    limits: { memoryMb: 4096, cpus: 2, pids: 512 },
    env: { LANG: "C.UTF-8" },
    ...over,
  };
}

const COMMON = [
  "run",
  "--detach",
  "--init",
  "--name=herdr-share-0001",
  "--hostname=pair-box",
  "--workdir=/workspace",
  "--user=10001:10001",
  "--cap-drop=ALL",
  "--cap-add=SETUID",
  "--cap-add=SETGID",
  "--cap-add=SYS_CHROOT",
  "--security-opt=no-new-privileges",
  "--read-only",
  "--tmpfs=/tmp:rw,nosuid,nodev,size=64m,mode=1777",
  "--tmpfs=/run:rw,nosuid,nodev,size=64m,uid=0,gid=0,mode=0755",
  "--pids-limit=512",
  "--memory=4096m",
  "--memory-swap=4096m",
  "--cpus=2",
  "--ipc=private",
  "--network=none",
];
/** What each engine keeps of the container's log: 20 MB at most. */
const LOGS = {
  docker: [
    "--log-driver=json-file",
    "--log-opt=max-size=10m",
    "--log-opt=max-file=2",
  ],
  podman: ["--log-driver=k8s-file", "--log-opt=max-size=20m"],
};
const TAIL = [
  "--label=herdr-world.share=share-0001",
  "--label=example.owner=pat",
  "--label=herdr-world.access=shared-account",
  "--env=HERDR_SHARE_ACCESS=shared-account",
  "--env=HERDR_SHARE_USERS=pair",
  "--env=LANG=C.UTF-8",
  "--mount=type=volume,src=share-0001-workspace,dst=/workspace",
  "registry.example/pair-box:1",
];

function refused(
  over: Partial<ShareRunSpec>,
  pattern: RegExp,
  context = ctx,
): void {
  let error: unknown;
  try {
    buildRunCommand(spec(over), context);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(RunSpecError);
  expect((error as Error).message).toMatch(pattern);
}

describe("buildRunCommand golden argv", () => {
  test("docker", () => {
    expect(buildRunCommand(spec(), ctx).argv).toEqual([
      "docker",
      ...COMMON,
      ...LOGS.docker,
      ...TAIL,
    ]);
  });

  test("podman with keep-id", () => {
    const { argv } = buildRunCommand(
      spec({ engine: "podman", podmanKeepId: true }),
      ctx,
    );
    expect(argv).toEqual([
      "podman",
      ...COMMON,
      ...LOGS.podman,
      "--userns=keep-id",
      ...TAIL,
    ]);
  });

  test("podman without keep-id has no userns flag", () => {
    const { argv } = buildRunCommand(spec({ engine: "podman" }), ctx);
    expect(argv.some((a) => a.startsWith("--userns"))).toBe(false);
  });

  test("per-person users, allowed read-only bind", () => {
    const { argv } = buildRunCommand(
      spec({
        users: { access: "per-person", people: ["dev-a", "dev-b"] },
        mounts: [{ kind: "bind", source: "/srv/shared/data", target: "/data" }],
      }),
      ctx,
    );
    expect(argv).toContain("--label=herdr-world.access=per-person");
    expect(argv).toContain("--env=HERDR_SHARE_USERS=dev-a,dev-b");
    expect(argv).toContain(
      "--mount=type=bind,src=/srv/shared/data,dst=/data,readonly",
    );
  });

  test("a writable bind drops readonly; a read-only volume adds it", () => {
    const { argv } = buildRunCommand(
      spec({
        mounts: [
          {
            kind: "bind",
            source: "/srv/shared",
            target: "/data",
            writable: true,
          },
          { kind: "volume", volume: "seed", target: "/seed", writable: false },
        ],
      }),
      ctx,
    );
    expect(argv).toContain("--mount=type=bind,src=/srv/shared,dst=/data");
    expect(argv).toContain("--mount=type=volume,src=seed,dst=/seed,readonly");
  });
});

describe("hardening invariants", () => {
  test.each(["docker", "podman"] as const)(
    "%s: never privileged, host-shared or auto-removed",
    (engine) => {
      const { argv } = buildRunCommand(spec({ engine }), ctx);
      expect(argv[0]).toBe(engine);
      for (const bad of [
        "--privileged",
        "--rm",
        "--network=host",
        "--pid=host",
        "--ipc=host",
        "--user=0",
        "--user=root",
      ]) {
        expect(argv.some((a) => a === bad || a.startsWith(`${bad}:`))).toBe(
          false,
        );
      }
      expect(argv).toContain("--cap-drop=ALL");
      expect(argv).toContain("--read-only");
      expect(argv.every((a) => typeof a === "string")).toBe(true);
    },
  );

  test.each(["docker", "podman"] as const)(
    "%s: no spec can ask for an engine network",
    (engine) => {
      const asked = {
        network: { mode: "open", networkName: "herdr-world-share-demo-net" },
      } as unknown as Partial<ShareRunSpec>;
      expect(() => buildRunCommand(spec({ engine, ...asked }), ctx)).toThrow(
        "The network must be none or internet.",
      );
    },
  );

  test.each([
    ["docker", "none"],
    ["podman", "none"],
    ["docker", "internet"],
    ["podman", "internet"],
  ] as const)(
    "%s with %s: the engine's network is none, no port is published and no privilege can be asked for",
    (engine, network) => {
      const asked = { capAdd: ["SYS_ADMIN"] } as Partial<ShareRunSpec>;
      const { argv } = buildRunCommand(
        spec({ engine, network, ...asked }),
        ctx,
      );
      const about = (name: string) =>
        argv.filter((arg) => arg.startsWith(`--${name}`));
      expect(about("network")).toEqual(["--network=none"]);
      expect(about("publish")).toEqual([]);
      expect(about("add-host")).toEqual([]);
      // Internet access is World's relay on the loopback, named by the
      // proxy settings and recorded by a label; nothing else changes.
      const proxy = about("env").filter((arg) => /_PROXY=/i.test(arg));
      const label = about("label").filter((arg) =>
        arg.includes("herdr-world.network"),
      );
      if (network === "internet") {
        expect(proxy).toContain("--env=HTTPS_PROXY=http://127.0.0.1:3128");
        expect(proxy).toContain("--env=no_proxy=localhost,127.0.0.1,::1");
        expect(label).toEqual(["--label=herdr-world.network=internet"]);
      } else {
        expect(proxy).toEqual([]);
        expect(label).toEqual([]);
      }
      // Only what the login server needs to become the ordinary user.
      expect(about("cap-add")).toEqual([
        "--cap-add=SETUID",
        "--cap-add=SETGID",
        "--cap-add=SYS_CHROOT",
      ]);
    },
  );

  test("a root user id is refused", () => {
    refused({ runAs: { uid: 0, gid: 0 } }, /user id/);
  });

  test("describeHardening is plain sentences", () => {
    const lines = describeHardening();
    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines) expect(line).toMatch(/\.$/);
  });

  test("describeHardening says there is no network of its own, and what that costs", () => {
    const lines = describeHardening();
    expect(lines.join(" ")).toContain("no network of its own");
    expect(lines.join(" ")).toContain("its tailnet");
    expect(lines).toContain(NO_DISK_LIMIT_NOTE);
    expect(lines.join(" ")).not.toMatch(/open for now|outbound/i);
  });
});

describe("validation refusals", () => {
  test("name, image, hostname, workdir, share id", () => {
    refused({ name: "bad name; rm" }, /container name/);
    refused({ name: "a".repeat(64) }, /container name/);
    refused({ name: "-lead" }, /container name/);
    refused({ image: "img; rm -rf /" }, /image/);
    refused({ image: "$(id)" }, /image/);
    refused({ image: "--privileged" }, /image/);
    refused({ image: "a/../b" }, /image/);
    refused({ hostname: "Bad_Host" }, /hostname/);
    refused({ workdir: "work" }, /absolute/);
    refused({ workdir: "/a/../etc" }, /\.\./);
    refused({ shareId: "x y" }, /share id/);
  });

  test("labels: reserved prefix and bad values", () => {
    refused({ labels: { "herdr-world.share": "other" } }, /belong to World/);
    refused({ labels: { Bad: "x" } }, /label name/);
    refused({ labels: { ok: "a b" } }, /plain value/);
  });

  test("users", () => {
    refused(
      { users: { access: "shared-account", user: "Root User" } },
      /user name/,
    );
    refused({ users: { access: "per-person", people: [] } }, /1 to 8/);
    refused({ users: { access: "per-person", people: ["a", "a"] } }, /once/);
    refused(
      { users: { access: "open" as never, user: "x" } as never },
      /access mode/,
    );
  });

  test("limits", () => {
    refused({ limits: { memoryMb: 1, cpus: 2, pids: 512 } }, /Memory/);
    refused({ limits: { memoryMb: 1024, cpus: 0, pids: 512 } }, /CPUs/);
    refused({ limits: { memoryMb: 1024, cpus: 2, pids: 1.5 } }, /Processes/);
    refused({ tmpfsMb: 0 }, /temporary folder/);
  });

  test("engine and keep-id", () => {
    refused({ engine: "lxc" as never }, /Docker or Podman/);
    refused({ podmanKeepId: true }, /Podman only/);
  });
});

describe("masked files", () => {
  const ACCOUNT_HOME = "/workspace/home";
  const CLAUDE_LOGIN_FILE = `${ACCOUNT_HOME}/.claude/.credentials.json`;

  test("each is an empty read-only file over a path in the workspace", () => {
    const { argv } = buildRunCommand(
      spec({ maskFiles: [CLAUDE_LOGIN_FILE] }),
      ctx,
    );
    expect(argv).toContain(
      `--mount=type=bind,src=/dev/null,dst=${CLAUDE_LOGIN_FILE},readonly`,
    );
  });

  test("a path outside the workspace, or the workspace itself, is refused", () => {
    for (const target of ["/etc/passwd", "/workspace", "/workspace2/x"])
      refused({ maskFiles: [target] }, /inside \/workspace/);
    refused({ maskFiles: [`${ACCOUNT_HOME}/../x`] }, /\.\./);
    refused({ maskFiles: ["relative/file"] }, /absolute/);
  });
});

describe("logins", () => {
  const key =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExample01 pat@example";

  test("the keys travel as one variable, and no port is ever published", () => {
    const { argv } = buildRunCommand(spec({ logins: [key] }), ctx);
    expect(argv).toContain(`--env=HERDR_SHARE_LOGINS=${key}`);
    expect(argv.some((arg) => /^(--publish|-p)/.test(arg))).toBe(false);
  });

  test("with no extra keys there is no variable: World's own key goes in later", () => {
    for (const logins of [[], undefined]) {
      const { argv } = buildRunCommand(spec({ logins }), ctx);
      expect(argv.some((arg) => arg.includes("HERDR_SHARE_LOGINS"))).toBe(
        false,
      );
    }
  });

  test("anything but public key lines is refused", () => {
    refused({ logins: ["ssh-rsa AAAAB3Nza short"] }, /public key line/);
    refused({ logins: [`${key}\nssh-ed25519 AAAA`] }, /public key line/);
    refused(
      { logins: ["-----BEGIN OPENSSH PRIVATE KEY-----"] },
      /public key line/,
    );
    refused({ logins: Array(9).fill(key) }, /at most 8 extra login keys/);
  });
});

describe("mounts", () => {
  test("a mount can't replace or reach into the container's system folders", () => {
    for (const target of ["/", "/proc", "/proc/sys", "/dev/shm", "/run/sshd"])
      refused(
        { mounts: [{ kind: "volume", volume: "data", target }] },
        /replace or reach into/,
      );
  });

  test("host folders: relative, traversal, outside the allow-list", () => {
    refused(
      { mounts: [{ kind: "bind", source: "srv/shared", target: "/d" }] },
      /absolute/,
    );
    refused(
      {
        mounts: [{ kind: "bind", source: "/srv/shared/../etc", target: "/d" }],
      },
      /\.\./,
    );
    refused(
      { mounts: [{ kind: "bind", source: "/etc", target: "/d" }] },
      /allowed/,
    );
    refused(
      { mounts: [{ kind: "bind", source: "/srv/shared", target: "/d" }] },
      /allowed/,
      {
        homeDir: "/home/example",
      },
    );
  });

  test("sensitive home folders are refused even when allow-listed", () => {
    const wide: RunSpecContext = {
      homeDir: "/home/example",
      bindAllowList: ["/home/example"],
    };
    for (const sensitive of [
      ".ssh",
      ".aws",
      ".config/gcloud",
      ".claude",
      ".codex",
    ]) {
      refused(
        {
          mounts: [
            {
              kind: "bind",
              source: `/home/example/${sensitive}`,
              target: "/d",
            },
          ],
        },
        /may not expose/,
        wide,
      );
      refused(
        {
          mounts: [
            {
              kind: "bind",
              source: `/home/example/${sensitive}/x`,
              target: "/d",
            },
          ],
        },
        /may not expose/,
        wide,
      );
    }
    // the home itself and its parents contain the sensitive folders
    refused(
      { mounts: [{ kind: "bind", source: "/home/example", target: "/d" }] },
      /may not expose/,
      wide,
    );
    refused(
      { mounts: [{ kind: "bind", source: "/home", target: "/d" }] },
      /may not expose/,
      {
        homeDir: "/home/example",
        bindAllowList: ["/"],
      },
    );
  });

  test("a project folder under the home is fine when allowed", () => {
    const ok: RunSpecContext = {
      homeDir: "/home/example",
      bindAllowList: ["/home/example/projects"],
    };
    const { argv } = buildRunCommand(
      spec({
        mounts: [
          {
            kind: "bind",
            source: "/home/example/projects/app",
            target: "/app",
          },
        ],
      }),
      ok,
    );
    expect(argv).toContain(
      "--mount=type=bind,src=/home/example/projects/app,dst=/app,readonly",
    );
  });

  test("targets and separators", () => {
    refused(
      { mounts: [{ kind: "volume", volume: "v", target: "/" }] },
      /replace/,
    );
    refused(
      { mounts: [{ kind: "volume", volume: "v", target: "/proc" }] },
      /replace/,
    );
    refused(
      { mounts: [{ kind: "volume", volume: "v", target: "/a,dst=/etc" }] },
      /cannot carry/,
    );
    refused(
      { mounts: [{ kind: "volume", volume: "bad,name", target: "/a" }] },
      /volume name/,
    );
    refused({ mounts: [{ kind: "tmpfs" } as never] }, /named volume/);
  });
});

describe("credentials", () => {
  test("env names that look like credentials are refused", () => {
    for (const key of [
      "API_TOKEN",
      "ANTHROPIC_API_KEY",
      "client_secret",
      "DB_PASSWORD",
      "GithubToken",
    ]) {
      refused({ env: { [key]: "x" } }, /looks like a credential/);
    }
  });

  test("env values that look like credentials are refused", () => {
    refused(
      { env: { NOTE: "ghp_abcdefghijklmnopqrstuvwxyz0123456789" } },
      /looks like a credential/,
    );
    refused(
      { env: { NOTE: "sk-abcdefghijklmnopqrstuvwxyz" } },
      /looks like a credential/,
    );
    refused(
      { env: { NOTE: "-----BEGIN OPENSSH PRIVATE KEY-----" } },
      /looks like a credential/,
    );
  });

  test("env names and values must be plain", () => {
    refused({ env: { "BAD NAME": "x" } }, /variable name/);
    refused({ env: { OK: "a\nb" } }, /one short line/);
  });

  test("the spec type has no credential field", () => {
    const keys = Object.keys(spec());
    expect(keys.some((k) => /token|secret|password|credential/i.test(k))).toBe(
      false,
    );
  });
});
