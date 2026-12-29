import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  type AgentProfile,
  STARTER_PROFILES,
} from "../../../shared/agentProfile";
import { hireNote } from "../../../shared/harnessAttachments";
import {
  harnessSupports,
  hireWarning,
  unattachable,
} from "../../../shared/hostHarnesses";
import {
  HarnessHostError,
  type HarnessRunner,
  tuiHarnessRunner,
} from "./host-harnesses";
import {
  CORE_LAUNCH_FILE_ARG,
  CORE_LAUNCH_FILE_NAME,
} from "../herdr-core/launch-file";
import { shHost } from "./harness-host.fixture";
import {
  LaunchRefused,
  resolveLaunchAttach,
  typedLaunchFits,
  typedLaunchLine,
} from "./profile-attach";

const profile = (over: Partial<AgentProfile>): AgentProfile => ({
  ...STARTER_PROFILES[0]!,
  id: "p",
  name: "Scout",
  skills: [],
  mcp_servers: [],
  ...over,
});

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0))
    fs.rmSync(home, { recursive: true, force: true });
});
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

/**
 * A synthetic host with neither Bun nor Node: `skills` are folders under
 * its home holding a SKILL.md, `files` its files, `codex` its Codex's
 * server list. `scripts` records each command line World ran there; `core`
 * reads the same host through herdr-core's file API.
 */
function host(
  setup: {
    skills?: string[];
    files?: Record<string, unknown>;
    codex?: unknown[];
    uname?: string;
  } = {},
) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "attach-home-"));
  homes.push(home);
  const repo = path.join(home, "work", "repo");
  fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
  for (const dir of setup.skills ?? [])
    write(path.join(home, dir, "SKILL.md"), "# skill\n");
  for (const [file, value] of Object.entries(setup.files ?? {}))
    write(path.join(home, file), JSON.stringify(value));
  const sh = shHost(home, {
    ...(setup.codex ? { codex: setup.codex } : {}),
    ...(setup.uname ? { uname: setup.uname } : {}),
  });
  return {
    home,
    repo,
    runner: sh.runner,
    core: sh.core,
    run: sh.run,
    scripts: sh.lines,
  };
}
const options = (on: { runner: HarnessRunner; repo: string }) => ({
  runner: on.runner,
  cwd: on.repo,
  hostLabel: "box",
});
const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => "",
    (error: unknown) => {
      expect(error).toBeInstanceOf(LaunchRefused);
      return (error as Error).message;
    },
  );
const codexServer = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  enabled: true,
  transport: { type: "stdio" },
  ...over,
});

describe("a profile's skills and servers, resolved where it starts", () => {
  test("nothing named reads nothing", async () => {
    const on = host();
    expect(await resolveLaunchAttach(profile({}), options(on))).toEqual({
      attach: {},
    });
    expect(on.scripts).toEqual([]);
  });

  test("Claude servers get a per-launch file written on the host, in the room", async () => {
    const on = host({
      skills: [".claude/skills/alpha"],
      files: {
        ".claude.json": {
          mcpServers: {
            github: { command: "example-github", env: { TOKEN: "t" } },
            docs: { type: "http", url: "https://example.com/docs" },
          },
        },
      },
    });
    const resolved = await resolveLaunchAttach(
      profile({
        harness: "claude",
        skills: ["alpha"],
        mcp_servers: ["github"],
      }),
      options(on),
    );
    const file = resolved.attach.claude_mcp_file!;
    expect(path.dirname(file)).toBe(
      path.join(on.home, ".cache", "herdr-world", "launch"),
    );
    expect(resolved.file).toBe(file);
    expect(resolved.note).toBeUndefined();
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual({
      mcpServers: {
        github: { command: "example-github", env: { TOKEN: "t" } },
      },
    });
    // Definitions travel on the write's input, never a command line.
    for (const script of on.scripts)
      expect(script).not.toContain("example-github");
  });

  test("on a herdr-core host, the per-launch file is handed to core and nothing is written on the host", async () => {
    const on = host({
      files: {
        ".claude.json": {
          mcpServers: {
            github: { command: "example-github", env: { TOKEN: "t" } },
            docs: { type: "http", url: "https://example.com/docs" },
          },
        },
      },
    });
    const resolved = await resolveLaunchAttach(
      profile({ harness: "claude", mcp_servers: ["github"] }),
      { ...options(on), put: true },
    );
    expect(resolved.attach).toEqual({ claude_mcp_file: CORE_LAUNCH_FILE_ARG });
    expect(resolved.file).toBeUndefined();
    expect(resolved.put?.name).toBe(CORE_LAUNCH_FILE_NAME);
    expect(JSON.parse(resolved.put!.content)).toEqual({
      mcpServers: {
        github: { command: "example-github", env: { TOKEN: "t" } },
      },
    });
    // World's launch folder was never made there.
    expect(
      fs.existsSync(path.join(on.home, ".cache", "herdr-world", "launch")),
    ).toBe(false);
    for (const script of on.scripts)
      expect(script).not.toContain("example-github");
  });

  test("a herdr-core host whose core cannot keep a file starts without its servers and says to update hc", async () => {
    const on = host({
      files: { ".claude.json": { mcpServers: { github: { command: "x" } } } },
    });
    const prepared = await resolveLaunchAttach(
      profile({ harness: "claude", mcp_servers: ["github"] }),
      { ...options(on), put: false },
    );
    expect(prepared.attach).toEqual({});
    expect(prepared.put).toBeUndefined();
    expect(prepared.note).toBe(
      "Scout started on box without its MCP servers (github): this host's herdr-core cannot keep a per-launch MCP file; update hc there.",
    );
    expect(
      fs.existsSync(path.join(on.home, ".cache", "herdr-world", "launch")),
    ).toBe(false);
  });

  test("Codex turns every other skill and server off by name", async () => {
    const on = host({
      skills: [".agents/skills/beta", ".codex/skills/other"],
      codex: [codexServer("linear"), codexServer("files", { enabled: false })],
    });
    const resolved = await resolveLaunchAttach(
      profile({ harness: "codex", skills: ["beta"], mcp_servers: ["files"] }),
      options(on),
    );
    expect(resolved.attach).toEqual({
      codex_other_skills: ["other"],
      codex_other_servers: ["linear"],
    });
  });

  test("a missing, unsigned or unapproved item refuses the start, naming it and the host", async () => {
    const on = host({
      codex: [codexServer("linear", { auth_status: "not_logged_in" })],
    });
    const message = await refusal(
      resolveLaunchAttach(
        profile({
          harness: "codex",
          skills: ["beta"],
          mcp_servers: ["linear"],
        }),
        options(on),
      ),
    );
    expect(message).toContain("Scout was not started on box");
    expect(message).toContain("missing skill beta");
    expect(message).toContain("linear needs sign in");
    expect(message).toContain("Next:");
    expect(message).not.toContain("college");
  });

  test("Codex turns off every server and skill past the published listing's limits", async () => {
    const servers = Array.from({ length: 65 }, (_, i) =>
      codexServer(`server${i}`),
    );
    const on = host({
      skills: Array.from({ length: 201 }, (_, i) => `.codex/skills/skill${i}`),
      codex: servers,
    });
    const resolved = await resolveLaunchAttach(
      profile({
        harness: "codex",
        skills: ["skill0"],
        mcp_servers: ["server0"],
      }),
      options(on),
    );
    expect(resolved.attach.codex_other_servers).toHaveLength(64);
    expect(resolved.attach.codex_other_servers).toContain("server64");
    expect(resolved.attach.codex_other_skills).toHaveLength(200);
    expect(resolved.attach.codex_other_skills).toContain("skill200");
    // A host with more than even a launch's read lists: refused.
    const more = host({
      codex: Array.from({ length: 10_001 }, (_, i) => codexServer(`s${i}`)),
    });
    expect(
      await refusal(
        resolveLaunchAttach(
          profile({ harness: "codex", mcp_servers: ["s0"] }),
          options(more),
        ),
      ),
    ).toContain("cannot turn off");
  });

  test("Codex with a server World cannot turn off refuses rather than attach it", async () => {
    const on = host({
      codex: [codexServer("files"), codexServer("dotted.name")],
    });
    expect(
      await refusal(
        resolveLaunchAttach(
          profile({ harness: "codex", mcp_servers: ["files"] }),
          options(on),
        ),
      ),
    ).toContain("cannot turn off");
  });

  test("a harness that cannot attach refuses before reading the host", async () => {
    const on = host();
    const message = await refusal(
      resolveLaunchAttach(
        profile({ harness: "kimi", skills: ["beta"] }),
        options(on),
      ),
    );
    expect(message).toContain("cannot be given skills per launch");
    expect(on.scripts).toEqual([]);
  });

  test("Pi gets each skill's folder on the host", async () => {
    const on = host({ skills: [".pi/agent/skills/gamma"] });
    expect(
      (
        await resolveLaunchAttach(
          profile({ harness: "pi", skills: ["gamma"] }),
          options(on),
        )
      ).attach,
    ).toEqual({
      pi_skill_paths: [path.join(on.home, ".pi", "agent", "skills", "gamma")],
    });
  });
});

describe("a start whose harness files cannot be read", () => {
  const named = profile({
    harness: "claude",
    skills: ["alpha"],
    mcp_servers: ["github"],
  });

  test("starts without the attachments, with a plain note of what was skipped and why", async () => {
    const failing: HarnessRunner = {
      windows: false,
      exec: async () => ({ code: 1, stdout: "", stderr: "" }),
      read: async () => {
        throw new HarnessHostError("unreadable");
      },
      write: async () => {},
    };
    expect(
      await resolveLaunchAttach(named, {
        runner: failing,
        cwd: "/work/repo",
        hostLabel: "box",
      }),
    ).toEqual({
      attach: {},
      note: "Scout started on box without its skills (alpha) and MCP servers (github): World could not read this host's harness files.",
    });
    // A runner that cannot reach the host at all: the same.
    const down = () => Promise.reject(new Error("ssh: connect refused"));
    const unreachable: HarnessRunner = {
      windows: false,
      exec: down,
      read: down,
      write: down,
    };
    const skipped = await resolveLaunchAttach(named, {
      runner: unreachable,
      cwd: "",
      hostLabel: "box",
    });
    expect(skipped.attach).toEqual({});
    expect(skipped.note).toContain(
      "World could not read this host's harness files",
    );
  });

  test("a harness file that is there but unreadable starts without them, never refused as missing", async () => {
    const on = host({
      skills: [".claude/skills/alpha"],
      files: { ".claude.json": { mcpServers: { github: { command: "x" } } } },
    });
    fs.chmodSync(path.join(on.home, ".claude.json"), 0o000);
    // Through the plain commands of a Herdr TUI host and through core's file.read.
    for (const runner of [on.runner, on.core])
      expect(
        await resolveLaunchAttach(named, {
          runner,
          cwd: on.repo,
          hostLabel: "box",
        }),
      ).toEqual({
        attach: {},
        note: "Scout started on box without its skills (alpha) and MCP servers (github): World could not read this host's harness files.",
      });
  });

  test("a Windows host starts without them too", async () => {
    let ran = 0;
    const windows: HarnessRunner = {
      windows: true,
      exec: async () => {
        ran++;
        return { code: 0, stdout: "", stderr: "" };
      },
      read: async () => {
        ran++;
        return null;
      },
      write: async () => {
        ran++;
      },
    };
    const prepared = await resolveLaunchAttach(
      profile({ harness: "pi", skills: ["gamma"] }),
      { runner: windows, cwd: "", hostLabel: "win-box" },
    );
    expect(prepared).toEqual({
      attach: {},
      note: "Scout started on win-box without its skills (gamma): World cannot read harness files on a Windows host yet.",
    });
    expect(ran).toBe(0);
  });

  test("a launch file World cannot write skips the servers with a note", async () => {
    const on = host({
      files: { ".claude.json": { mcpServers: { github: { command: "x" } } } },
    });
    // This host takes no input: the per-launch file cannot be written.
    const noInput = tuiHarnessRunner({ windows: false, run: on.run });
    const prepared = await resolveLaunchAttach(
      profile({ harness: "claude", mcp_servers: ["github"] }),
      { runner: noInput, cwd: on.repo, hostLabel: "box" },
    );
    expect(prepared.attach).toEqual({});
    expect(prepared.file).toBeUndefined();
    expect(prepared.note).toBe(
      "Scout started on box without its MCP servers (github): World could not write its per-launch MCP file there.",
    );
  });
});

describe("what the hall knows before a hire", () => {
  const harnesses = (state: string) => ({
    connection_id: "c",
    generation: 1,
    read_at: 0,
    harnesses: [
      {
        harness: "claude" as const,
        readiness: null,
        state: "unknown" as const,
        supports: harnessSupports("claude"),
        skills: [{ name: "alpha", source: "user" as const }],
        servers: [
          {
            name: "github",
            transport: "stdio" as const,
            scope: "user" as const,
            state: state as "enabled",
          },
        ],
      },
    ],
  });
  test("names what is missing or blocked, and nothing when all is there", () => {
    const claude = profile({
      harness: "claude",
      skills: ["alpha"],
      mcp_servers: ["github"],
    });
    expect(hireWarning(claude, harnesses("enabled"))).toBeNull();
    expect(hireWarning(claude, harnesses("needs-approval"))).toBe(
      "MCP server github needs approval on this host.",
    );
    // An item only the room's repository may hold never blocks a hire.
    const repoOnly = { ...claude, skills: ["zeta"], mcp_servers: ["project"] };
    expect(hireWarning(repoOnly, harnesses("enabled"))).toBeNull();
    expect(hireNote(repoOnly, harnesses("enabled"))).toBe(
      "Not in this host's own folders: skill zeta, MCP server project. The start looks in the room's repository too.",
    );
    expect(hireNote(claude, harnesses("enabled"))).toBeNull();
    expect(
      unattachable(profile({ harness: "agy", mcp_servers: ["x"] })),
    ).toHaveLength(1);
  });
});

describe("a launch Herdr types into a shell", () => {
  test("fits the terminal's line, shorter on macOS", () => {
    const args = ["-c", "x".repeat(2_000)];
    expect(typedLaunchFits("codex", args, "linux")).toBe(true);
    expect(typedLaunchFits("codex", args, "darwin")).toBe(false);
  });

  const refuse = (reason: string) => new LaunchRefused(reason);
  const launchScript = (on: { home: string }, line: string | null) => {
    const file = /^sh '(.+)'$/.exec(line ?? "")?.[1] ?? "";
    expect(path.dirname(file)).toBe(
      path.join(on.home, ".cache", "herdr-world", "launch"),
    );
    return fs.readFileSync(file, "utf8");
  };

  test("a short launch is typed as it is, without asking the host", async () => {
    const on = host();
    expect(
      await typedLaunchLine(
        on.runner,
        { binary: "codex", args: ["-m", "x"] },
        refuse,
      ),
    ).toBeNull();
    expect(on.scripts).toEqual([]);
  });

  test("a profile naming nothing still learns the host's platform", async () => {
    // A 1500-character role: fits Linux, not macOS.
    const args = ["-c", `developer_instructions="${"r".repeat(1_500)}"`];
    const linux = host({ uname: "Linux" });
    expect(
      await typedLaunchLine(linux.runner, { binary: "codex", args }, refuse),
    ).toBeNull();
    expect(linux.scripts).toHaveLength(1);
    const mac = host({ uname: "Darwin" });
    const line = await typedLaunchLine(
      mac.runner,
      { binary: "codex", args },
      refuse,
    );
    expect(launchScript(mac, line)).toContain("exec 'codex' '-c'");
    expect(mac.scripts.length).toBeGreaterThan(1);
    // The options travel on the write's input, never a command line.
    for (const script of mac.scripts)
      expect(script).not.toContain("developer_instructions");
  });

  test("a launch past the line runs from a per-launch script, or is refused", async () => {
    const others = Array.from({ length: 199 }, (_, i) => `skill${i}`);
    const args = [
      "-c",
      `skills.config=[${others.map((name) => `{name="${name}",enabled=false}`).join(",")}]`,
    ];
    const on = host();
    const line = await typedLaunchLine(
      on.runner,
      { binary: "codex", args, platform: "linux" },
      refuse,
    );
    expect(launchScript(on, line)).toContain("skill198");
    for (const script of on.scripts) expect(script).not.toContain("skill198");
    const broken: HarnessRunner = {
      windows: false,
      exec: async () => ({ code: 1, stdout: "", stderr: "" }),
      read: async () => null,
      write: () => Promise.reject(new HarnessHostError("unwritable")),
    };
    expect(
      await refusal(
        typedLaunchLine(
          broken,
          { binary: "codex", args, platform: "linux" },
          refuse,
        ),
      ),
    ).toContain("could not write its launch script");
  });
});
