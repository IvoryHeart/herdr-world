/**
 * World's one harness registry: every harness World knows, as data, keyed by
 * Herdr's agent id. A harness's name and colour, how World finds and checks
 * its program, what World reads of it (transcripts, usage, memory), its
 * skills folder, where its MCP servers live and the harness's own command to
 * add one, and what World can give it per launch all live here and nowhere
 * else. Adding a harness is its adapter plus one entry here.
 *
 * The service publishes, per host, every harness in this registry plus any
 * other the host's runtime reports, with whether it is installed and signed
 * in there and what it supports (`harnesses` in `world.snapshot`, shaped by
 * shared/hostHarnesses.ts). Views and the CLI read that published list; they
 * never keep a list of their own.
 *
 * Pure data and pure functions: the service and the browser both import it.
 */

/**
 * Supported: World gives it exactly the profile's set per launch, checked
 * with that harness in isolation. Planned: a mechanism exists but is not
 * exact, not documented or not checked. Not built: only editing the user's
 * configuration or replacing the harness's home would do it.
 */
export type HarnessSupport = {
  state: "supported" | "planned" | "not-built";
  reason: string;
};

/** How World finds the program on a host and asks whether it is signed in. */
export type HarnessProbe = {
  /** The executable, as Herdr starts it for the kind. */
  binary: string;
  aliases?: readonly string[];
  /** Default install locations, for service PATHs that lack them. */
  paths: readonly string[];
  /**
   * Its status command (arguments after the binary) and how to read it:
   * `json` reads `loggedIn`; `exit` requires a recognized message and exit.
   */
  status?: { args: readonly string[]; read: "json" | "exit" };
  /** Its login command (arguments after the binary). */
  login?: readonly string[];
};

export type FolderHome = {
  variables: readonly string[];
  default: string;
  /** A second, named directory under HOME, containing agent and profiles. */
  nameUnderHome?: string;
  windows?: "roaming" | "local";
};
export type HarnessFolders = {
  home: FolderHome;
  data?: FolderHome;
  profiles?: { root: string; suffix: string; xdg: string };
  siblings?: { prefix: string; all: readonly string[]; any: readonly string[] };
  parts: {
    internal?: readonly string[];
    sessions?: readonly string[];
    skills?: string;
    settings?: string;
    userFile?: { inHome: string; atDefault: string };
    processRecord?: string;
  };
};

export type HarnessEntry = {
  folders: HarnessFolders | null;
  /** Herdr's agent id: what a profile's harness and a launch's kind hold. */
  id: string;
  /** Its full product name, as Integrations and search show it. */
  name: string;
  colour: string;
  /** Other names runtimes and harness files use for it. */
  aliases: readonly string[];
  /** Herdr's integration registry lists it (World's Integrations window). */
  integration: boolean;
  probe: HarnessProbe;
  /** World's transcript reader for it (server/src/agent/chat-harnesses.ts). */
  transcript: string | null;
  /** World reads its usage (server/src/usage). */
  usage: boolean;
  /** The Library reads its memory and instruction files (server/src/memory). */
  memory: boolean;
  skills: {
    /** Giving a launch exactly a profile's skills. */
    attach: HarnessSupport;
    /**
     * The user skill folder **Copy to…** copies into, `~`-relative; `shared`
     * when other harnesses read the same folder. Null with the reason when
     * World does not know one.
     */
    folder: { path: string; shared: boolean } | { path: null; reason: string };
  };
  mcp: {
    /** Giving a launch exactly a profile's MCP servers. */
    attach: HarnessSupport;
    /** Where its servers are defined, in plain words; null when unknown. */
    where: string | null;
    /**
     * The harness's own command to add a server, shown under **Add
     * server…**: World never runs it or writes a server itself. Null with
     * the reason when the harness has none World knows.
     */
    add:
      | { command: string; url?: string }
      | { command: null; reason: string; url?: string };
  };
  /** Model, effort and permission choices World maps per launch. */
  launch: {
    models: readonly string[];
    efforts: readonly string[];
    permissions: readonly (readonly [string, string])[];
  } | null;
  /** Its own plugin or package registry; World never browses it. */
  plugins: HarnessSupport;
  /** How to install it: a command to copy, or a page to open. */
  install: { command?: string; url?: string };
};

const supported = (reason: string): HarnessSupport => ({
  state: "supported",
  reason,
});
const planned = (reason: string): HarnessSupport => ({
  state: "planned",
  reason,
});
const notBuilt = (reason: string): HarnessSupport => ({
  state: "not-built",
  reason,
});

const unchecked = (name: string) => ({
  skills: {
    attach: notBuilt(
      `World has not checked how to give ${name} skills per launch.`,
    ),
    folder: {
      path: null,
      reason: `World does not know ${name}'s skill folder.`,
    },
  },
  mcp: {
    attach: notBuilt(
      `World has not checked how to give ${name} MCP servers per launch.`,
    ),
    where: null,
    add: {
      command: null,
      reason: `World knows no command that adds a server to ${name}.`,
    },
  },
  plugins: notBuilt(`World does not browse ${name}'s plugins.`),
});

type Base = Pick<
  HarnessEntry,
  "id" | "name" | "colour" | "aliases" | "integration"
> &
  Partial<Omit<HarnessEntry, "id" | "name" | "colour">>;

/** An entry with every fact World has not checked filled in plainly. */
function entry(base: Base): HarnessEntry {
  return {
    probe: { binary: base.id, paths: [`$HOME/.local/bin/${base.id}`] },
    folders: null,
    transcript: null,
    usage: false,
    memory: false,
    launch: null,
    install: {},
    ...unchecked(base.name),
    ...base,
  };
}

// The browser reads published folder and readiness observations. Keep the
// service's discovery rules, probes and reader flags beside each harness,
// but let Vite drop those literals from the browser's copy of the registry.
declare const __HERDR_WORLD_BROWSER__: boolean | undefined;
const onHost =
  typeof __HERDR_WORLD_BROWSER__ === "undefined" || !__HERDR_WORLD_BROWSER__;

/**
 * Per-launch skills and MCP servers as checked on 2026-12-03 in isolation
 * (scratch homes, fake servers): openspec/specs/world-harness-integration/
 * notes.md, "Per-launch skills and MCP servers". In Integrations' order.
 */
const ENTRIES: readonly HarnessEntry[] = [
  entry({
    id: "claude",
    ...(onHost && {
      folders: {
        home: { variables: ["CLAUDE_CONFIG_DIR"], default: "~/.claude" },
        siblings: {
          prefix: ".claude",
          all: ["projects/"],
          any: ["settings.json", ".credentials.json", "sessions/"],
        },
        parts: {
          skills: "skills",
          internal: ["todos", "statsig", "shell-snapshots"],
          sessions: ["projects"],
          settings: "settings.json",
          userFile: { inHome: ".claude.json", atDefault: "~/.claude.json" },
          processRecord: "sessions/<pid>.json",
        },
      },
      probe: {
        binary: "claude",
        paths: ["$HOME/.local/bin/claude", "$HOME/.claude/local/claude"],
        status: { args: ["auth", "status"], read: "json" },
        login: ["auth", "login"],
      },
      transcript: "claude",
      usage: true,
      memory: true,
      plugins: notBuilt(
        "Claude's plugin marketplaces are managed with `claude plugin`.",
      ),
    }),
    name: "Claude Code",
    colour: "#e69f00",
    aliases: ["claude-code"],
    integration: true,
    skills: {
      attach: supported(
        "Loaded at start through the agent definition; Claude can still find the other skills on this host.",
      ),
      folder: { path: "~/.claude/skills", shared: false },
    },
    mcp: {
      attach: supported(
        "Only the named servers, from a per-launch file on the host (--mcp-config with --strict-mcp-config).",
      ),
      where:
        "Claude's settings (~/.claude.json) and the repository's .mcp.json",
      add: {
        command: "claude mcp add --scope user <name> -- <command> [args…]",
        url: "https://code.claude.com/docs/en/mcp",
      },
    },
    launch: {
      models: ["opus", "sonnet", "haiku"],
      efforts: [],
      permissions: [
        ["default", "Ask before edits and commands"],
        ["acceptEdits", "Edit files freely, ask before commands"],
        ["plan", "Read and plan only"],
        ["bypassPermissions", "Never ask (trusted worktrees only)"],
      ],
    },
    install: { url: "https://code.claude.com/docs" },
  }),
  entry({
    id: "codex",
    ...(onHost && {
      folders: {
        home: { variables: ["CODEX_HOME"], default: "~/.codex" },
        siblings: {
          prefix: ".codex",
          all: [],
          any: ["config.toml", "auth.json", "sessions/"],
        },
        parts: {
          skills: "~/.agents/skills",
          internal: ["log"],
          sessions: ["sessions", "archived_sessions"],
          settings: "config.toml",
        },
      },
      probe: {
        binary: "codex",
        paths: [
          "$HOME/.local/bin/codex",
          "/opt/homebrew/bin/codex",
          "/usr/local/bin/codex",
        ],
        status: { args: ["login", "status"], read: "exit" },
        // The device flow also works when the host has no browser (SSH).
        login: ["login", "--device-auth"],
      },
      transcript: "codex",
      usage: true,
      memory: true,
      plugins: notBuilt(
        "Codex's plugin marketplaces are managed with `codex plugin marketplace`.",
      ),
    }),
    name: "Codex",
    colour: "#56b4e9",
    aliases: [],
    integration: true,
    skills: {
      attach: supported(
        "Only the named skills: every other skill is turned off for this launch (skills.config).",
      ),
      folder: { path: "~/.agents/skills", shared: true },
    },
    mcp: {
      attach: supported(
        "Only the named servers: the others are turned off for this launch (mcp_servers.<name>.enabled).",
      ),
      where: "Codex's config.toml (~/.codex/config.toml)",
      add: {
        command: "codex mcp add <name> -- <command> [args…]",
        url: "https://developers.openai.com/codex/mcp",
      },
    },
    launch: {
      models: [],
      efforts: ["low", "medium", "high"],
      permissions: [
        ["on-request", "The model asks when it needs to"],
        ["never", "Never ask; the sandbox still applies"],
      ],
    },
    install: { command: "npm install -g @openai/codex" },
  }),
  entry({
    id: "pi",
    ...(onHost && {
      folders: {
        home: { variables: ["PI_CODING_AGENT_DIR"], default: "~/.pi/agent" },
        parts: { skills: "~/.agents/skills", sessions: ["sessions"] },
      },
      // Pi checks readiness per provider (`pi auth check --provider`), so
      // World reports only whether it is installed.
      probe: { binary: "pi", paths: ["$HOME/.local/bin/pi"] },
      transcript: "pi",
      usage: true,
      memory: true,
      plugins: notBuilt("Pi's packages are installed with `pi install`."),
    }),
    name: "Pi",
    colour: "#009e73",
    aliases: ["pi-agent", "pi-coding-agent"],
    integration: true,
    skills: {
      attach: supported(
        "Only the named skills: discovery is off and each skill is given by its folder (--no-skills --skill).",
      ),
      folder: { path: "~/.agents/skills", shared: true },
    },
    mcp: {
      attach: planned(
        "Pi 0.87 has no MCP support; Pi 1.x needs an extension World would ship.",
      ),
      where: null,
      add: {
        command: null,
        reason: "Pi has no MCP support of its own.",
        url: "https://pi.dev",
      },
    },
    install: { url: "https://pi.dev" },
  }),
  entry({
    id: "omp",
    ...(onHost && {
      folders: {
        home: {
          variables: ["PI_CODING_AGENT_DIR", "PI_CONFIG_DIR"],
          default: "~/.omp/agent",
          nameUnderHome: "PI_CONFIG_DIR",
        },
        profiles: { root: "../profiles", suffix: "agent", xdg: "omp" },
        parts: { sessions: ["sessions"] },
      },
      memory: true,
      transcript: "omp",
      plugins: notBuilt("omp's plugins are managed with `omp plugin`."),
    }),
    name: "Oh My Pi",
    colour: "#c79a5e",
    aliases: ["oh-my-pi"],
    integration: true,
    skills: {
      attach: planned(
        "omp documents --skills, but it was not installed where World's check ran, so it is unchecked.",
      ),
      folder: {
        path: null,
        reason: "omp has no documented user skill folder.",
      },
    },
    mcp: {
      attach: planned(
        "A --config overlay with enabledServers is undocumented together with imported servers.",
      ),
      where: null,
      add: {
        command: null,
        reason: "World does not know an Oh My Pi command that adds a server.",
      },
    },
  }),
  entry({
    id: "copilot",
    ...(onHost && {
      folders: {
        home: { variables: ["COPILOT_HOME"], default: "~/.copilot" },
        parts: { skills: "skills" },
      },
      memory: true,
    }),
    name: "GitHub Copilot",
    colour: "#8fa8ff",
    aliases: ["github-copilot"],
    integration: true,
  }),
  entry({
    id: "devin",
    ...(onHost && {
      folders: {
        home: {
          variables: [],
          default: "$XDG_CONFIG_HOME/devin",
          windows: "roaming",
        },
        parts: { skills: "skills" },
      },
      memory: true,
    }),
    name: "Devin",
    colour: "#5fb0a0",
    aliases: [],
    integration: true,
  }),
  entry({
    id: "droid",
    ...(onHost && {
      folders: {
        home: { variables: [], default: "~/.factory" },
        parts: { skills: "skills" },
      },
      memory: true,
    }),
    name: "Droid",
    colour: "#d55e00",
    aliases: [],
    integration: true,
  }),
  entry({
    id: "kimi",
    ...(onHost && {
      folders: {
        home: { variables: ["KIMI_CODE_HOME"], default: "~/.kimi-code" },
        parts: { skills: "~/.agents/skills", sessions: ["sessions"] },
      },
      transcript: "kimi",
      memory: true,
      plugins: notBuilt("Kimi's plugins are managed with /plugins."),
    }),
    name: "Kimi Code",
    colour: "#5fcf95",
    aliases: ["kimi-code", "kimicodecli"],
    integration: true,
    skills: {
      attach: planned(
        "--skills-dir replaces only the user and project folders; built-in and plugin skills still load.",
      ),
      folder: { path: "~/.agents/skills", shared: true },
    },
    mcp: {
      attach: notBuilt(
        "Kimi reads servers only from its home, and a new home needs a new login.",
      ),
      where: "Kimi's own home folder",
      add: {
        command: null,
        reason: "World does not know a Kimi command that adds a server.",
      },
    },
  }),
  entry({
    id: "opencode",
    ...(onHost && {
      folders: {
        home: {
          variables: ["OPENCODE_CONFIG_DIR"],
          default: "$XDG_CONFIG_HOME/opencode",
        },
        parts: { skills: "skills" },
      },
      memory: true,
    }),
    name: "OpenCode",
    colour: "#7fd8c8",
    aliases: [],
    integration: true,
  }),
  entry({
    id: "kilo",
    ...(onHost && {
      folders: {
        home: { variables: [], default: "$XDG_CONFIG_HOME/kilo" },
        parts: { skills: "~/.kilo/skills" },
      },
      memory: true,
      probe: {
        binary: "kilo",
        aliases: ["kilo-code"],
        paths: ["$HOME/.local/bin/kilo", "$HOME/.local/bin/kilo-code"],
      },
    }),
    name: "Kilo Code",
    colour: "#c0e070",
    aliases: ["kilo-code"],
    integration: true,
  }),
  entry({
    id: "hermes",
    ...(onHost && {
      folders: {
        home: {
          variables: ["HERMES_HOME"],
          default: "~/.hermes",
          windows: "local",
        },
        parts: { skills: "skills", sessions: ["state.db"] },
      },
      memory: true,
    }),
    name: "Hermes",
    colour: "#f09090",
    aliases: ["hermes-agent"],
    integration: true,
  }),
  entry({
    id: "qodercli",
    ...(onHost && {
      folders: {
        home: { variables: ["QODER_CONFIG_DIR"], default: "~/.qoder" },
        parts: { skills: "skills" },
      },
      memory: true,
      probe: {
        binary: "qodercli",
        aliases: ["qoder", "qoderclicn", "qodercn"],
        paths: ["$HOME/.local/bin/qodercli"],
      },
    }),
    name: "Qoder",
    colour: "#5b7fd6",
    aliases: ["qoder", "qoderclicn", "qodercn"],
    integration: true,
  }),
  entry({
    id: "qwen",
    ...(onHost && {
      folders: {
        home: { variables: ["QWEN_HOME"], default: "~/.qwen" },
        parts: { skills: "skills" },
      },
      memory: true,
    }),
    name: "Qwen Code",
    colour: "#9d8cff",
    aliases: [],
    integration: true,
  }),
  entry({
    id: "letta",
    name: "Letta",
    colour: "#d0a0e0",
    aliases: [],
    integration: true,
  }),
  entry({
    id: "cursor",
    ...(onHost && {
      folders: {
        home: { variables: ["CURSOR_CONFIG_DIR"], default: "~/.cursor" },
        parts: { skills: "skills" },
      },
      memory: true,
      probe: {
        binary: "cursor-agent",
        paths: ["$HOME/.local/bin/cursor-agent"],
      },
    }),
    name: "Cursor",
    colour: "#a6b0c0",
    aliases: ["cursor-agent"],
    integration: true,
  }),
  entry({
    id: "mastracode",
    ...(onHost && {
      memory: true,
    }),
    name: "Mastra Code",
    colour: "#90d070",
    aliases: [],
    integration: true,
  }),
  entry({
    id: "antigravity-cli",
    ...(onHost && {
      // https://github.com/herdrdev/herdr/blob/v0.9.5/src/integration/env.rs (antigravity_cli_dir)
      // Hooks use config. https://antigravity.google/docs/cli/using/ documents
      // the runtime default. The data overrides retain World reader compatibility.
      folders: {
        home: {
          variables: ["ANTIGRAVITY_CLI_CONFIG_DIR"],
          default: "~/.gemini/config",
        },
        data: {
          variables: ["ANTIGRAVITY_HOME", "GEMINI_HOME"],
          default: "~/.gemini/antigravity-cli",
        },
        parts: { skills: "skills", sessions: ["conversations"] },
      },
      memory: true,
      probe: { binary: "agy", paths: ["$HOME/.local/bin/agy"] },
      transcript: "agy",
      plugins: notBuilt("Antigravity's plugins are managed with /plugin."),
    }),
    name: "Antigravity",
    colour: "#ee78b4",
    aliases: ["antigravity", "agy"],
    integration: true,
    skills: {
      attach: notBuilt("Antigravity runs skills only as /<name> in a session."),
      folder: { path: "~/.gemini/config/skills", shared: false },
    },
    mcp: {
      attach: notBuilt(
        "Antigravity reads servers only from its global or workspace mcp_config.json.",
      ),
      where: "Antigravity's mcp_config.json",
      add: {
        command: null,
        reason:
          "Antigravity adds servers from its own MCP store inside a session; World has no command for it.",
      },
    },
  }),
  entry({
    id: "grok",
    ...(onHost && {
      // https://github.com/herdrdev/herdr/blob/v0.9.5/src/integration/env.rs (grok_dir)
      // Herdr's override precedes the CLI's own GROK_HOME documented at
      // https://docs.grok.com/build/settings/reference
      folders: {
        home: {
          variables: ["GROK_CONFIG_DIR", "GROK_HOME"],
          default: "~/.grok",
        },
        parts: { skills: "skills", sessions: ["sessions"] },
      },
      memory: true,
      transcript: "grok",
      plugins: notBuilt(
        "Grok's marketplaces are managed with `grok plugin marketplace`.",
      ),
    }),
    name: "Grok",
    colour: "#d8dce6",
    aliases: ["grok-build"],
    integration: true,
    skills: {
      attach: planned(
        "--plugin-dir only adds skills; disabled skills have no per-launch override.",
      ),
      folder: { path: "~/.grok/skills", shared: false },
    },
    mcp: {
      attach: notBuilt(
        "Grok reads servers only from its home, and a new home needs a new login.",
      ),
      where: "Grok's own home folder",
      add: {
        command: null,
        reason: "World does not know a Grok command that adds a server.",
      },
    },
  }),
  entry({
    id: "kiro",
    ...(onHost && {
      probe: { binary: "kiro-cli", paths: ["$HOME/.local/bin/kiro-cli"] },
    }),
    name: "Kiro",
    colour: "#8f9ab8",
    aliases: ["kiro-cli"],
    integration: false,
  }),
  entry({
    id: "muse",
    ...(onHost && {
      folders: {
        home: { variables: [], default: "$XDG_DATA_HOME/muse" },
        parts: { sessions: ["sessions"] },
      },
      transcript: "muse",
      plugins: notBuilt("Muse documents no registry."),
    }),
    name: "Muse",
    colour: "#8f9ab8",
    aliases: ["muse-code"],
    integration: false,
    skills: {
      attach: notBuilt(
        "Muse has no skills option, and its --agents definitions have no skills field.",
      ),
      folder: {
        path: null,
        reason: "Muse is not in Herdr's integration registry.",
      },
    },
    mcp: {
      attach: notBuilt("Muse reads servers only from its settings.json."),
      where: "Muse's settings.json",
      add: {
        command: null,
        reason:
          "World does not know a Muse command that adds a server; add it to its settings.json.",
      },
    },
  }),
  entry({
    id: "gemini",
    ...(onHost && {
      folders: {
        home: { variables: ["GEMINI_HOME"], default: "~/.gemini" },
        parts: { sessions: ["tmp"] },
      },
      usage: true,
    }),
    name: "Gemini",
    colour: "#f2cf55",
    aliases: ["gemini-cli"],
    integration: false,
    mcp: {
      attach: notBuilt(
        "World has not checked how to give Gemini MCP servers per launch.",
      ),
      where: "Gemini's settings.json (~/.gemini/settings.json)",
      add: {
        command: "gemini mcp add --scope user <name> <command> [args…]",
        url: "https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md",
      },
    },
  }),
];

const BY_ID = new Map<string, HarnessEntry>();
for (const each of ENTRIES) {
  BY_ID.set(each.id, each);
  for (const alias of each.aliases)
    if (!BY_ID.has(alias)) BY_ID.set(alias, each);
}

/** Every harness in the registry, in Integrations' order. */
export const HARNESS_REGISTRY: readonly HarnessEntry[] = ENTRIES;

/**
 * The registry's entry for a harness id or one of its aliases; a harness the
 * registry lacks (one a runtime reports that World has not met) gets a plain
 * entry with every capability unchecked, so it is still listed everywhere.
 */
export function harnessEntry(id: string): HarnessEntry {
  return (
    BY_ID.get(id) ??
    entry({
      id,
      name: id.charAt(0).toUpperCase() + id.slice(1),
      colour: "#8f9ab8",
      aliases: [],
      integration: false,
    })
  );
}

/** Whether the registry has an entry for this id or alias. */
export const knownHarness = (id: string) => BY_ID.has(id);

/** Herdr's agent id for a harness id or alias ("agy" → "antigravity-cli"). */
export const harnessId = (id: string) => BY_ID.get(id)?.id ?? id;
