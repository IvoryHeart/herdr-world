import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { runCli } from "./index";
import { integrationPaths } from "./integration-paths";
import { createTestCli, type TestCli } from "./test-context";
import { WORLD_SKILL_VERSION } from "./integration";
import { WORLD_SKILL } from "./world-skill";

let cli: TestCli;
afterEach(() => cli?.cleanup());
const paths = {
  pi: ".agents/skills",
  omp: null,
  claude: ".claude/skills",
  codex: ".agents/skills",
  copilot: ".copilot/skills",
  devin: ".config/devin/skills",
  droid: ".factory/skills",
  kimi: ".agents/skills",
  opencode: ".config/opencode/skills",
  kilo: ".kilo/skills",
  hermes: ".hermes/skills",
  qodercli: ".qoder/skills",
  qwen: ".qwen/skills",
  letta: null,
  cursor: ".cursor/skills",
  mastracode: null,
  "antigravity-cli": ".gemini/config/skills",
  grok: ".grok/skills",
};

test("status lists exactly Herdr's harnesses and writes nothing", async () => {
  cli = createTestCli();
  expect(await runCli(["integration", "status"], cli.context)).toBe(0);
  expect(cli.output).toEqual([
    ...Object.entries(paths).map(
      ([name, path]) =>
        `${name}: ${path ? `not installed (~/${path}/herdr-world/SKILL.md)` : "unsupported (no documented skill folder)"}`,
    ),
    "herdr-app: not installed (~/.config/herdr-app/layouts/world.json)",
  ]);
  expect(readdirSync(cli.home)).toEqual([]);
});

test("every supported harness round trips preserving Herdr and restoring settings", async () => {
  cli = createTestCli();
  for (const [name, path] of Object.entries(paths)) {
    if (!path) {
      expect(await runCli(["integration", "install", name], cli.context)).toBe(
        1,
      );
      continue;
    }
    const config =
      name === "kilo"
        ? ".config/kilo"
        : name === "pi"
          ? ".pi/agent"
          : name === "codex"
            ? ".codex"
            : name === "kimi"
              ? ".kimi-code"
              : dirname(path);
    mkdirSync(join(cli.home, config), { recursive: true });
    const skills = join(cli.home, path);
    mkdirSync(skills, { recursive: true });
    const settings = join(cli.home, config, "settings.json");
    writeFileSync(settings, '{"hooks":{"Herdr":"keep"},"statusLine":"keep"}');
    expect(await runCli(["integration", "install", name], cli.context)).toBe(0);
    const file = join(skills, "herdr-world/SKILL.md");
    const text = readFileSync(file, "utf8");
    expect(text).toStartWith("---\nname: herdr-world\n");
    expect(text).toContain(
      `HERDR_WORLD_INTEGRATION_ID=${["pi", "codex", "kimi"].includes(name) ? "shared" : name}\n`,
    );
    expect(text).toEndWith(WORLD_SKILL);
    expect(await runCli(["integration", "status", name], cli.context)).toBe(0);
    expect(cli.output.at(-1)).toContain(`: current (v${WORLD_SKILL_VERSION})`);
    writeFileSync(
      file,
      text.replace(
        `HERDR_WORLD_INTEGRATION_VERSION=${WORLD_SKILL_VERSION}`,
        "HERDR_WORLD_INTEGRATION_VERSION=0",
      ),
    );
    await runCli(["integration", "status", name], cli.context);
    expect(cli.output.at(-1)).toContain(": outdated (v0)");
    expect(await runCli(["integration", "install", name], cli.context)).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(text);
    expect(await runCli(["integration", "uninstall", name], cli.context)).toBe(
      0,
    );
    expect(readdirSync(skills)).toEqual([]);
    expect(readFileSync(settings, "utf8")).toBe(
      '{"hooks":{"Herdr":"keep"},"statusLine":"keep"}',
    );
  }
});

test("missing config refuses without creating a harness home; shared status and removal name all consumers", async () => {
  cli = createTestCli();
  expect(await runCli(["integration", "install", "codex"], cli.context)).toBe(
    1,
  );
  expect(readdirSync(cli.home)).toEqual([]);
  mkdirSync(join(cli.home, ".codex"));
  await runCli(["integration", "install", "codex"], cli.context);
  for (const name of ["codex", "pi", "kimi"]) {
    await runCli(["integration", "status", name], cli.context);
    expect(cli.output.at(-1)).toBe(
      `${name}: current (v${WORLD_SKILL_VERSION}) (~/.agents/skills/herdr-world/SKILL.md)`,
    );
  }
  await runCli(["integration", "uninstall", "codex"], cli.context);
  expect(cli.output.join("\n")).toContain("Pi and Kimi");
  expect(existsSync(join(cli.home, ".agents/skills/herdr-world"))).toBe(false);
});

test("harness and XDG variables resolve paths while shared skills remain under HOME", async () => {
  cli = createTestCli();
  const env = cli.context.runtime.env;
  for (const [variable, name] of [
    ["CLAUDE_CONFIG_DIR", "claude"],
    ["HERMES_HOME", "hermes"],
    ["GROK_HOME", "grok"],
    ["COPILOT_HOME", "copilot"],
    ["QODER_CONFIG_DIR", "qodercli"],
    ["QWEN_HOME", "qwen"],
    ["CURSOR_CONFIG_DIR", "cursor"],
    ["ANTIGRAVITY_CLI_CONFIG_DIR", "antigravity-cli"],
    ["OPENCODE_CONFIG_DIR", "opencode"],
    ["GROK_CONFIG_DIR", "grok"],
  ]) {
    env[variable!] = join(cli.home, variable!);
    mkdirSync(env[variable!]!);
    expect(await runCli(["integration", "install", name!], cli.context)).toBe(
      0,
    );
    expect(
      existsSync(join(env[variable!]!, "skills/herdr-world/SKILL.md")),
    ).toBe(true);
  }
  delete env.OPENCODE_CONFIG_DIR;
  env.XDG_CONFIG_HOME = join(cli.home, "xdg");
  for (const name of ["devin", "opencode"]) {
    mkdirSync(join(env.XDG_CONFIG_HOME, name), { recursive: true });
    expect(await runCli(["integration", "install", name], cli.context)).toBe(0);
    expect(
      existsSync(
        join(env.XDG_CONFIG_HOME, name, "skills/herdr-world/SKILL.md"),
      ),
    ).toBe(true);
  }
  for (const [variable, name] of [
    ["CODEX_HOME", "codex"],
    ["PI_CODING_AGENT_DIR", "pi"],
    ["KIMI_CODE_HOME", "kimi"],
  ]) {
    env[variable!] = join(cli.home, variable!);
    mkdirSync(env[variable!]!);
    expect(await runCli(["integration", "install", name!], cli.context)).toBe(
      0,
    );
    expect(
      existsSync(join(cli.home, ".agents/skills/herdr-world/SKILL.md")),
    ).toBe(true);
  }
});

test("malformed, wrong-ID and future markers; preserve unrelated files on removal", async () => {
  cli = createTestCli();
  const folder = join(cli.home, ".claude/skills/herdr-world");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "SKILL.md");
  for (const marker of [
    "",
    "HERDR_WORLD_INTEGRATION_VERSION=nope",
    "HERDR_WORLD_INTEGRATION_ID=codex\nHERDR_WORLD_INTEGRATION_VERSION=1",
  ]) {
    writeFileSync(file, marker);
    await runCli(["integration", "status", "claude"], cli.context);
    expect(cli.output.at(-1)).toContain(": outdated");
    for (const action of ["install", "uninstall"]) {
      expect(await runCli(["integration", action, "claude"], cli.context)).toBe(
        1,
      );
      expect(readFileSync(file, "utf8")).toBe(marker);
    }
  }
  unlinkSync(file);
  await runCli(["integration", "install", "claude"], cli.context);
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace(
      `VERSION=${WORLD_SKILL_VERSION}`,
      "VERSION=99",
    ),
  );
  await runCli(["integration", "status", "claude"], cli.context);
  expect(cli.output.at(-1)).toContain("current (v99)");
  writeFileSync(join(folder, "keep.txt"), "user content");
  await runCli(["integration", "uninstall", "claude"], cli.context);
  expect(readdirSync(folder)).toEqual(["keep.txt"]);
});

test("tilde and empty overrides, XDG precedence and Windows config fallbacks", () => {
  cli = createTestCli();
  const runtime = cli.context.runtime;
  runtime.env.CLAUDE_CONFIG_DIR = "~/custom-claude";
  expect(integrationPaths("claude", runtime)?.config).toBe(
    join(cli.home, "custom-claude"),
  );
  runtime.env.CLAUDE_CONFIG_DIR = "";
  expect(integrationPaths("claude", runtime)?.config).toBe(
    join(cli.home, ".claude"),
  );
  runtime.platform = "win32";
  runtime.env.APPDATA = join(cli.home, "roaming");
  runtime.env.LOCALAPPDATA = join(cli.home, "local");
  expect(integrationPaths("devin", runtime)?.config).toBe(
    join(cli.home, "roaming/devin"),
  );
  expect(integrationPaths("hermes", runtime)?.config).toBe(
    join(cli.home, "local/hermes"),
  );
  runtime.env.XDG_CONFIG_HOME = join(cli.home, "xdg");
  expect(integrationPaths("devin", runtime)?.config).toBe(
    join(cli.home, "xdg/devin"),
  );
});

test("refuses symlinked managed folders and files without changing their targets", async () => {
  cli = createTestCli();
  const skills = join(cli.home, ".claude/skills");
  mkdirSync(skills, { recursive: true });
  const other = join(cli.home, "other");
  mkdirSync(other);
  writeFileSync(join(other, "SKILL.md"), "keep");
  symlinkSync(other, join(skills, "herdr-world"));
  for (const action of ["install", "uninstall"]) {
    expect(await runCli(["integration", action, "claude"], cli.context)).toBe(
      1,
    );
    expect(readFileSync(join(other, "SKILL.md"), "utf8")).toBe("keep");
  }
  unlinkSync(join(skills, "herdr-world"));
  mkdirSync(join(skills, "herdr-world"));
  symlinkSync(join(other, "SKILL.md"), join(skills, "herdr-world/SKILL.md"));
  for (const action of ["install", "uninstall"]) {
    expect(await runCli(["integration", action, "claude"], cli.context)).toBe(
      1,
    );
    expect(readFileSync(join(other, "SKILL.md"), "utf8")).toBe("keep");
  }
});

test.skipIf(process.getuid?.() === 0)(
  "install and uninstall refuse an unreadable skill whose ownership cannot be checked",
  async () => {
    cli = createTestCli();
    mkdirSync(join(cli.home, ".claude/skills/herdr-world"), {
      recursive: true,
    });
    const file = join(cli.home, ".claude/skills/herdr-world/SKILL.md");
    writeFileSync(file, "unreadable");
    chmodSync(file, 0o000);
    expect(
      await runCli(["integration", "install", "claude"], cli.context),
    ).toBe(1);
    expect(
      await runCli(["integration", "uninstall", "claude"], cli.context),
    ).toBe(1);
    chmodSync(file, 0o600);
    expect(readFileSync(file, "utf8")).toBe("unreadable");
  },
);

test("strict command usage; unsupported removal writes nothing; absent removal persists intent", async () => {
  cli = createTestCli();
  for (const args of [
    [],
    ["install"],
    ["uninstall"],
    ["install", "gemini"],
    ["status", "codex", "extra"],
    ["status", "--unknown"],
    ["enable", "claude"],
    ["sync", "claude"],
  ]) {
    expect(await runCli(["integration", ...args], cli.context)).toBe(2);
  }
  expect(readdirSync(cli.home)).toEqual([]);
  expect(await runCli(["integration", "--help"], cli.context)).toBe(0);
  for (const name of ["omp", "letta", "mastracode"]) {
    expect(await runCli(["integration", "uninstall", name], cli.context)).toBe(
      1,
    );
  }
  expect(
    await runCli(["integration", "uninstall", "claude"], cli.context),
  ).toBe(0);
  expect(
    existsSync(
      join(cli.home, ".config/herdr-world/integrations/claude.disabled"),
    ),
  ).toBe(true);
});

test("skill guide changes require a version bump", () => {
  // Version -> guide digest: append a new version when the guide changes.
  const digests: Record<number, string> = {
    1: "094336333630edbf6ed474d0be6278fe18bf997bd5c2187b3c194925dc0eb43b",
    2: "d84016adbcd751ff9a029149008afa6938a08e6153a72c6f8964eeb8ab499d74",
    3: "fe85aec47b97d22ea3da55e7d9b5a66e15be730e4c20339fe407d54d79754e82",
    4: "e5563e5eef5e1c7b485a3d1341e9716fa4ce24267a2d2e554203292d807e718d",
    5: "308875a85fcf4da406ae7242573bbcaad829b7f6b2f04ba56688e0a065687fff",
    6: "0f1b2bd0335beb7719615a7eb402d2c3ef399e48b6988f5925f3d475b2b8aa10",
    7: "edb691603b9b49eb7b6987634107b472da61905e96dcd12fb1c6d4ac7787ee49",
    8: "1fa61a7d9522a4a737e1920555284f7f3d7f4b6f85a52559909778f7ed6585ac",
    9: "a74de06764682d464956318ebec0a6e16b54bfdef35e129411e5410728995ed0",
    10: "5c2b470b05b99fe33ff1dc9bd5e68e693468f3f2f15e9bb55bf6ea9b955f2b8d",
    11: "72fc634c8992a4f4649d1245d37ae1a39aef33c8d8ec2d9e66b7082da098adae",
    12: "671ac850263b4687da3b8743b0f6e846c3480a9f615b91cd217d814b6ce05c49",
    13: "21da77cc794b7f7aecc06cde95f724a816c01cfb14a0017b125e8acdac4f440e",
    14: "e0282c8359294c8a2dfb60c73c7438e053b5b7979e5d43bd15d3413ede2e4dcd",
    15: "a79402d151667c314419168a24f37d229d313d78a89e0ab053593b2b4bff5215",
    16: "67d138f9ac86467da2ae40b03aed1c6a47c907c5b01282615139457c316a286e",
    17: "181f6667d64ae733028f34d476243a7091d3869171782ff687373ec1bfa89516",
    18: "e771f7532dba9209c2e1d1a0803b45f96d5aed61aad1e162f5d2837894fc0b49",
  };
  expect(createHash("sha256").update(WORLD_SKILL).digest("hex")).toBe(
    digests[WORLD_SKILL_VERSION]!,
  ); // Version 18 (#1975): open doc <path>. Version 17: desktop reads and desk moves. Version 16: open settings <place>.
  // Version 15 (#1837): sharing makes a copy the owner can open where a
  // path doesn't reach, from a Herdr pane or a herdr-core terminal alike.
  expect(WORLD_SKILL).not.toContain("only text");
  expect(WORLD_SKILL).toContain("World keeps a temporary copy");
  expect(WORLD_SKILL).toContain("Herdr pane or herdr-core terminal on");
});

test("discovers marked accounts, installs both taps and scopes removal and sync", async () => {
  cli = createTestCli();
  const roots = [
    ".claude_work",
    ".claude_personal",
    ".claude_bak",
    ".claude-code-router",
    ".claude_old.2024",
  ];
  for (const name of roots) {
    const root = join(cli.home, name);
    mkdirSync(join(root, "projects"), { recursive: true });
    writeFileSync(join(root, "settings.json"), "{}");
  }
  writeFileSync(join(cli.home, ".claude.json"), "{}");
  const run = (...args: string[]) =>
    runCli(["integration", ...args], cli.context);
  expect(await run("install", "claude")).toBe(0);
  const skill = (name: string) =>
    existsSync(join(cli.home, name, "skills/herdr-world/SKILL.md"));
  expect(roots.filter(skill)).toEqual(roots.slice(0, 2));
  for (const root of roots.slice(0, 2))
    expect(
      readFileSync(join(cli.home, root, "settings.json"), "utf8"),
    ).toContain("herdr-world-claude-tap");
  cli.output.length = 0;
  expect(await run("status", "claude")).toBe(0);
  expect(cli.output).toHaveLength(2);
  const key = cli.output
    .find((row) => row.includes("work"))!
    .match(/([a-f0-9]{12}) marker/)![1]!;
  expect(await run("uninstall", "claude", "--folder", key)).toBe(0);
  expect(await run("sync")).toBe(0);
  expect(roots.filter(skill)).toEqual([".claude_personal"]);
  expect(await run("install", "claude", "--folder", "~/.claude_work")).toBe(0);
  expect(roots.filter(skill)).toEqual(roots.slice(0, 2));
  expect(await run("install", "claude", "--folder", "~/.claude_bak")).toBe(2);
});

test("a harness opt-out covers future folders and a selected install restores just one", async () => {
  cli = createTestCli();
  const root = (name: string) => join(cli.home, name);
  const skill = (name: string) => root(name + "/skills/herdr-world/SKILL.md");
  const settings = (name: string) => root(name + "/settings.json");
  const call = (...args: string[]) =>
    runCli(["integration", ...args], cli.context);
  mkdirSync(root(".claude"));
  expect(await call("install", "claude")).toBe(0);
  expect(await call("uninstall", "claude")).toBe(0);
  for (const name of [".claude_work", ".claude_personal"]) {
    mkdirSync(root(name + "/projects"), { recursive: true });
    writeFileSync(settings(name), "{}");
  }
  expect(await call("sync")).toBe(0);
  for (const name of [".claude_work", ".claude_personal"]) {
    expect(existsSync(skill(name))).toBe(false);
    expect(readFileSync(settings(name), "utf8")).toBe("{}");
  }
  expect(
    await call("install", "claude", "--folder", root(".claude_work")),
  ).toBe(0);
  unlinkSync(skill(".claude_work"));
  expect(await call("sync")).toBe(0);
  expect(existsSync(skill(".claude_work"))).toBe(true);
  expect(existsSync(skill(".claude"))).toBe(false);
  expect(existsSync(skill(".claude_personal"))).toBe(false);
  expect(await call("uninstall", "claude")).toBe(0);
  expect(await call("sync")).toBe(0);
  expect(existsSync(skill(".claude_work"))).toBe(false);
  expect(await call("install", "claude")).toBe(0);
  expect(await call("uninstall", "claude", "--folder", root(".claude"))).toBe(
    0,
  );
  expect(await call("sync")).toBe(0);
  expect(existsSync(skill(".claude"))).toBe(false);
  expect(existsSync(skill(".claude_work"))).toBe(true);
});
