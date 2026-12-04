import { describe, expect, test } from "bun:test";
import {
  type AgentProfile,
  STARTER_PROFILES,
} from "../../../shared/agentProfile";
import {
  hireNote,
  hireWarning,
  unattachable,
} from "../../../shared/harnessColleges";
import type { CollegeRunner } from "./colleges";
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

/** A host whose college program answers `replies` in order. */
function host(...replies: Record<string, unknown>[]) {
  const inputs: Record<string, unknown>[] = [];
  const runner: CollegeRunner = {
    local: true,
    windows: false,
    run: async (script) => {
      inputs.push(JSON.parse(/'(\{[^']*\})'$/.exec(script)![1]!));
      return { code: 0, stdout: JSON.stringify(replies.shift() ?? {}) };
    },
  };
  return { runner, inputs };
}
const options = (runner: CollegeRunner) => ({
  runner,
  cwd: "/work/repo",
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

describe("a profile's skills and servers, resolved where it starts", () => {
  test("nothing named reads nothing", async () => {
    const { runner, inputs } = host();
    expect(await resolveLaunchAttach(profile({}), options(runner))).toEqual({
      attach: {},
    });
    expect(inputs).toEqual([]);
  });

  test("Claude servers get a per-launch file built on the host, in the room", async () => {
    const { runner, inputs } = host(
      {
        platform: "linux",
        claude: {
          skills: [{ name: "alpha", source: "user" }],
          servers: [
            {
              name: "github",
              transport: "stdio",
              scope: "user",
              state: "enabled",
            },
          ],
        },
      },
      { file: "/home/example/.cache/herdr-world/launch/ab12cd34ef.json" },
    );
    const resolved = await resolveLaunchAttach(
      profile({
        harness: "claude",
        skills: ["alpha"],
        mcp_servers: ["github"],
      }),
      options(runner),
    );
    expect(resolved.attach).toEqual({
      claude_mcp_file:
        "/home/example/.cache/herdr-world/launch/ab12cd34ef.json",
    });
    expect(inputs).toEqual([
      { mode: "read", cwd: "/work/repo", paths: false, all: true },
      { mode: "claude-file", cwd: "/work/repo", names: ["github"] },
    ]);
  });

  test("Codex turns every other skill and server off by name", async () => {
    const { runner } = host({
      codex: {
        skills: [
          { name: "beta", source: "shared" },
          { name: "other", source: "user" },
        ],
        servers: [
          { name: "linear", state: "enabled" },
          { name: "files", state: "disabled" },
        ],
      },
    });
    const resolved = await resolveLaunchAttach(
      profile({ harness: "codex", skills: ["beta"], mcp_servers: ["files"] }),
      options(runner),
    );
    expect(resolved.attach).toEqual({
      codex_other_skills: ["other"],
      codex_other_servers: ["linear"],
    });
  });

  test("a missing, unsigned or unapproved item refuses the start, naming it and the host", async () => {
    const { runner } = host({
      codex: {
        skills: [],
        servers: [{ name: "linear", state: "needs-sign-in" }],
      },
    });
    const message = await refusal(
      resolveLaunchAttach(
        profile({
          harness: "codex",
          skills: ["beta"],
          mcp_servers: ["linear"],
        }),
        options(runner),
      ),
    );
    expect(message).toContain("Scout was not started on box");
    expect(message).toContain("missing skill beta");
    expect(message).toContain("linear needs sign in");
    expect(message).toContain("Next:");
  });

  test("Codex turns off every server and skill past the published listing's limits", async () => {
    const servers = Array.from({ length: 65 }, (_, i) => ({
      name: `server${i}`,
      state: "enabled",
    }));
    const skills = Array.from({ length: 201 }, (_, i) => ({
      name: `skill${i}`,
      source: "user",
    }));
    const { runner, inputs } = host({ codex: { skills, servers } });
    const resolved = await resolveLaunchAttach(
      profile({
        harness: "codex",
        skills: ["skill0"],
        mcp_servers: ["server0"],
      }),
      options(runner),
    );
    // A launch's read asks for every item.
    expect(inputs[0]).toMatchObject({ mode: "read", all: true });
    expect(resolved.attach.codex_other_servers).toHaveLength(64);
    expect(resolved.attach.codex_other_servers).toContain("server64");
    expect(resolved.attach.codex_other_skills).toHaveLength(200);
    expect(resolved.attach.codex_other_skills).toContain("skill200");
    // A host whose folders hold more than even that read: refused.
    const { runner: more } = host({
      codex: { skills, servers, truncated: true },
    });
    expect(
      await refusal(
        resolveLaunchAttach(
          profile({ harness: "codex", mcp_servers: ["server0"] }),
          options(more),
        ),
      ),
    ).toContain("cannot turn off");
  });

  test("Codex with a server World cannot turn off refuses rather than attach it", async () => {
    const { runner } = host({
      codex: {
        skills: [],
        servers: [
          { name: "files", state: "enabled" },
          { name: "dotted.name", state: "enabled" },
        ],
      },
    });
    expect(
      await refusal(
        resolveLaunchAttach(
          profile({ harness: "codex", mcp_servers: ["files"] }),
          options(runner),
        ),
      ),
    ).toContain("cannot turn off");
  });

  test("a harness whose college cannot attach refuses before reading the host", async () => {
    const { runner, inputs } = host();
    const message = await refusal(
      resolveLaunchAttach(
        profile({ harness: "kimi", skills: ["beta"] }),
        options(runner),
      ),
    );
    expect(message).toContain("cannot be given skills per launch");
    expect(inputs).toEqual([]);
  });

  test("Pi gets each skill's folder on the host", async () => {
    const { runner } = host({
      pi: {
        skills: [
          { name: "gamma", source: "user", path: "/home/example/s/gamma" },
        ],
        servers: [],
      },
    });
    expect(
      (
        await resolveLaunchAttach(
          profile({ harness: "pi", skills: ["gamma"] }),
          options(runner),
        )
      ).attach,
    ).toEqual({ pi_skill_paths: ["/home/example/s/gamma"] });
  });
});

describe("what the hall knows before a hire", () => {
  const colleges = (state: string) => ({
    connection_id: "c",
    generation: 1,
    read_at: 0,
    colleges: [
      {
        harness: "claude" as const,
        readiness: null,
        state: "unknown" as const,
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
    expect(hireWarning(claude, colleges("enabled"))).toBeNull();
    expect(hireWarning(claude, colleges("needs-approval"))).toBe(
      "MCP server github needs approval on this host.",
    );
    // An item only the room's repository may hold never blocks a hire.
    const repoOnly = { ...claude, skills: ["zeta"], mcp_servers: ["project"] };
    expect(hireWarning(repoOnly, colleges("enabled"))).toBeNull();
    expect(hireNote(repoOnly, colleges("enabled"))).toBe(
      "Not in this host's own folders: skill zeta, MCP server project. The start looks in the room's repository too.",
    );
    expect(hireNote(claude, colleges("enabled"))).toBeNull();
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
  const script = "/home/example/.cache/herdr-world/launch/ab12cd34ef.sh";

  test("a short launch is typed as it is, without asking the host", async () => {
    const { runner, inputs } = host();
    expect(
      await typedLaunchLine(
        runner,
        { binary: "codex", args: ["-m", "x"] },
        refuse,
      ),
    ).toBeNull();
    expect(inputs).toEqual([]);
  });

  test("a profile naming nothing still learns the host's platform", async () => {
    // A 1500-character role: fits Linux, not macOS.
    const args = ["-c", `developer_instructions="${"r".repeat(1_500)}"`];
    const linux = host({ platform: "linux" });
    expect(
      await typedLaunchLine(linux.runner, { binary: "codex", args }, refuse),
    ).toBeNull();
    expect(linux.inputs).toEqual([{ mode: "platform" }]);
    const mac = host({ platform: "darwin" }, { file: script });
    expect(
      await typedLaunchLine(mac.runner, { binary: "codex", args }, refuse),
    ).toBe(`sh '${script}'`);
    expect(mac.inputs[1]).toEqual({ mode: "script", binary: "codex", args });
  });

  test("a launch past the line runs from a per-launch script, or is refused", async () => {
    const others = Array.from({ length: 199 }, (_, i) => `skill${i}`);
    const args = [
      "-c",
      `skills.config=[${others.map((name) => `{name="${name}",enabled=false}`).join(",")}]`,
    ];
    const { runner, inputs } = host({ file: script });
    expect(
      await typedLaunchLine(
        runner,
        { binary: "codex", args, platform: "linux" },
        refuse,
      ),
    ).toBe(`sh '${script}'`);
    expect(inputs).toEqual([{ mode: "script", binary: "codex", args }]);
    const broken = host({});
    expect(
      await refusal(
        typedLaunchLine(
          broken.runner,
          { binary: "codex", args, platform: "linux" },
          refuse,
        ),
      ),
    ).toContain("could not write its launch script");
  });
});
