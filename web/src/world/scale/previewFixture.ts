/**
 * The World view's preview scene (`?scene=world-preview`): a synthetic
 * World shaped like the design's prototype (docs/design/world-view/
 * prototype.html), so every island, bridge, room, agent state and lens can
 * be seen and compared with it. Four hosts: Studio, Buildbox and Atlas
 * ready, the Pi lab stale, and Edge with nothing installed; ten rooms in their chosen colours, Evals a tower
 * of nine desks; agents working, asking, blocked, out of fuel, finished,
 * quiet and idle, shells beside some of them; two agents in the bin.
 *
 * It runs on the same page-local runtime as the Town scale scene
 * (sceneRuntime.ts): its runtime calls, Mark reviewed and bin are answered
 * in the page, World's Board document is read but never written, and
 * nothing reaches Herdr; a reload starts it afresh. Studio is this machine
 * (`worldPreviewGrouping`), and the asking and blocked agents are its
 * Needs you (`worldPreviewNeedsYou`): two ask the prototype's questions
 * (`worldPreviewAsks`), Terraform waits on a permission prompt
 * (`worldPreviewScreens`) and every agent says its own task. Every name,
 * path and identifier is synthetic.
 * With `&townWarehouseFixture&shipyardFixture&apartments-preview=blocks
 * &usageFixture&memoryFixture` the Warehouse, harbour, Apartments,
 * Observatory and Library fill too (their own testing switches, all in the
 * page).
 */

import {
  harnessSupports,
  type HostHarness,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import type { WorldProfiles } from "../../../../shared/worldProfiles";
import {
  deriveHostGrouping,
  type HostGrouping,
} from "../../../../shared/hostGrouping";
import type { UsageLimit } from "../../../../shared/usage";
import type { Pane, Tab, Workspace } from "../../types";
import type { WorldRuntimeConnection } from "../runtimeStore";
import type { WorldAsk } from "../worldAsks";
import type { WorldNeedsYou } from "../worldNeedsYou";
import type { TerminalColor } from "../terminalColor";
import { hostAuthority } from "../../../../shared/worldFacts";
import { workspaceColorKey } from "../../../../shared/terminalColor";
import { publishSceneSnapshot } from "./scaleScene";
import { installPreviewScene } from "./previewSceneSlot";

/** An agent's state in the preview, and what Herdr reports for it. */
type PreviewState =
  | "working"
  | "asking"
  | "blocked"
  | "fuel"
  | "done"
  | "quiet"
  | "idle";
const STATUS: Record<PreviewState, string> = {
  working: "working",
  asking: "blocked",
  blocked: "blocked",
  fuel: "blocked",
  done: "done",
  quiet: "working",
  idle: "idle",
};

type PreviewDesk = {
  name: string;
  harness?: "claude" | "codex" | "pi";
  state?: PreviewState;
  task?: string;
  /** Shells beside the agent. */
  shells?: number;
  /** What an asking agent asks, as World's asks store holds it. */
  ask?: { question: string; options: string[]; minutesAgo: number };
  /** The command a blocked agent waits for permission to run, and where. */
  allow?: { command: string; where: string };
};
type PreviewRoom = {
  name: string;
  colour: TerminalColor | null;
  desks: PreviewDesk[];
};
type PreviewHost = {
  name: string;
  stale?: boolean;
  rooms: PreviewRoom[];
};

const HOSTS: readonly PreviewHost[] = [
  {
    name: "studio",
    rooms: [
      {
        name: "storefront",
        colour: "red",
        desks: [
          {
            name: "checkout",
            harness: "claude",
            state: "working",
            task: "Validate the shipping address before payment",
            shells: 1,
          },
          {
            name: "search",
            harness: "codex",
            state: "done",
            task: "Fixed the flaky search snapshot tests",
          },
          {
            name: "a11y",
            harness: "claude",
            state: "quiet",
            task: "Audit focus order on the cart page",
          },
          {
            name: "images",
            harness: "claude",
            state: "working",
            task: "Serve hero images as AVIF",
          },
        ],
      },
      {
        name: "api",
        colour: "blue",
        desks: [
          {
            name: "auth",
            harness: "claude",
            state: "asking",
            task: "Asks: rotate refresh tokens now?",
            ask: {
              question:
                "Should the refresh token rotate on every request, or only when it is within 5 minutes of expiry?",
              options: [
                "Rotate on every request",
                "Only near expiry",
                "Show me the trade-off",
              ],
              minutesAgo: 12,
            },
          },
          {
            name: "billing",
            harness: "codex",
            state: "working",
            task: "Prorate invoices on a plan change",
            shells: 2,
          },
          {
            name: "rate-limit",
            harness: "claude",
            state: "working",
            task: "Add per-key rate limits",
          },
        ],
      },
      {
        name: "design-system",
        colour: "yellow",
        desks: [
          {
            name: "tokens",
            harness: "claude",
            state: "quiet",
            task: "Rename colour tokens to the new scale",
          },
          {
            name: "icons",
            harness: "codex",
            state: "working",
            task: "Redraw the icon set on a 16 px grid",
          },
        ],
      },
    ],
  },
  {
    name: "buildbox",
    rooms: [
      {
        name: "mobile",
        colour: "green",
        desks: [
          {
            name: "onboarding",
            harness: "claude",
            state: "asking",
            task: "Asks: which welcome copy ships?",
            ask: {
              question:
                "The welcome screen has two hero illustrations in the design. Which one ships in 2.4?",
              options: ["Sunrise", "Harbour", "Neither yet"],
              minutesAgo: 5,
            },
          },
          {
            name: "push",
            harness: "codex",
            state: "done",
            task: "Kept APNs tokens fresh",
          },
          {
            name: "release",
            harness: "claude",
            state: "working",
            task: "Ship build 2.4 to TestFlight",
          },
        ],
      },
      {
        name: "docs",
        colour: "pink",
        desks: [
          {
            name: "examples",
            harness: "claude",
            state: "working",
            task: "Write a five-minute quick start",
          },
          {
            name: "changelog",
            harness: "claude",
            state: "done",
            task: "Drafted the changelog",
          },
          {
            name: "guide",
            harness: "codex",
            state: "working",
            task: "Replace links to the retired Office view",
          },
          { name: "notes", harness: "pi", state: "idle" },
        ],
      },
      {
        name: "infra",
        colour: "teal",
        desks: [
          {
            name: "terraform",
            harness: "claude",
            state: "blocked",
            task: "Blocked: the staging plan needs a database resize",
            allow: {
              command: "terraform plan -out=tfplan",
              where: "infra/staging",
            },
          },
          { name: "shell" },
        ],
      },
      {
        name: "evals",
        colour: "purple",
        desks: [
          {
            name: "grader",
            harness: "claude",
            state: "working",
            task: "Grade the support-reply eval set",
          },
          {
            name: "judge",
            harness: "codex",
            state: "working",
            task: "Pairwise-judge ranker v7 against v6",
          },
          {
            name: "sampler",
            harness: "claude",
            state: "quiet",
            task: "Sample fresh queries for the golden set",
          },
          {
            name: "scorer",
            harness: "claude",
            state: "working",
            task: "Recompute BLEU for the translations eval",
          },
          {
            name: "regress",
            harness: "codex",
            state: "done",
            task: "Found regressions between v6 and v7",
          },
          {
            name: "golden",
            harness: "claude",
            state: "working",
            task: "Refresh golden answers for billing",
          },
          {
            name: "drift",
            harness: "claude",
            state: "working",
            task: "Watch for prompt drift",
          },
          { name: "reports", harness: "pi", state: "idle" },
          { name: "shell" },
        ],
      },
    ],
  },
  {
    name: "atlas",
    rooms: [
      {
        name: "ml-pipeline",
        colour: "purple",
        desks: [
          {
            name: "trainer",
            harness: "claude",
            state: "working",
            task: "Tune the learning-rate schedule",
          },
          {
            name: "eval",
            harness: "codex",
            state: "fuel",
            task: "Out of fuel: Codex's weekly limit",
          },
          { name: "notebook", harness: "claude", state: "idle" },
        ],
      },
      {
        name: "data-jobs",
        colour: "orange",
        desks: [
          {
            name: "backfill",
            harness: "claude",
            state: "quiet",
            task: "Backfill October order events",
          },
          { name: "export", harness: "codex", state: "idle" },
        ],
      },
    ],
  },
  {
    name: "pi-lab",
    stale: true,
    rooms: [
      {
        name: "sensors",
        colour: null,
        desks: [
          { name: "probe", harness: "pi", state: "idle" },
          { name: "shell" },
        ],
      },
    ],
  },
];

/** The desks the preview puts in the bin: their agents wait for the bus. */
const BINNED = ["studio-storefront-images", "buildbox-docs-notes"] as const;

/** A quiet agent's session last moved this long before the page loaded. */
const QUIET_MS = 25 * 60_000;

const connectionId = (host: PreviewHost) => `scene-${host.name}`;
const workspaceId = (host: PreviewHost, room: PreviewRoom) =>
  `${host.name}-${room.name}`;

function connection(
  host: PreviewHost,
  index: number,
  loadedAt: number | undefined,
): WorldRuntimeConnection {
  const workspaces: Workspace[] = [];
  const tabs: Tab[] = [];
  const panes: Pane[] = [];
  host.rooms.forEach((room, r) => {
    const workspace = workspaceId(host, room);
    let roomPanes = 0;
    room.desks.forEach((desk, d) => {
      const tabId = `${workspace}-${desk.name}`;
      const seats =
        (desk.state ? 1 : 0) + (desk.shells ?? (desk.state ? 0 : 1));
      for (let p = 0; p < seats; p++) {
        const agent = p === 0 && desk.state;
        panes.push({
          pane_id: `${tabId}-p${p}`,
          terminal_id: `${tabId}-term${p}`,
          workspace_id: workspace,
          tab_id: tabId,
          focused: p === 0,
          cwd: `/synthetic/${room.name}`,
          agent: agent ? (desk.harness ?? "claude") : "",
          agent_status: agent ? STATUS[desk.state!] : "unknown",
          task_summary: agent ? desk.task : undefined,
          ...(agent && desk.state === "quiet" && loadedAt !== undefined
            ? { last_activity_at: loadedAt - QUIET_MS }
            : {}),
          revision: 1,
        });
      }
      roomPanes += seats;
      tabs.push({
        tab_id: tabId,
        workspace_id: workspace,
        number: d + 1,
        label: desk.name,
        focused: d === 0,
        pane_count: seats,
        agent_status: desk.state ? STATUS[desk.state] : "unknown",
      });
    });
    workspaces.push({
      workspace_id: workspace,
      number: r + 1,
      label: room.name,
      focused: r === 0,
      pane_count: roomPanes,
      tab_count: room.desks.length,
      active_tab_id: `${workspace}-${room.desks[0]!.name}`,
      cwd: `/synthetic/${room.name}`,
      agent_status: "working",
    });
  });
  const stale = host.stale === true;
  return {
    connectionId: connectionId(host),
    label: host.name,
    source: "saved-profile",
    isDefault: index === 0,
    state: "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale,
    actionable: !stale,
    authority: hostAuthority({
      state: "ready",
      actionable: !stale,
      stale,
      generation: 1,
      snapshot_generation: 1,
    }),
    snapshot: publishSceneSnapshot({ workspaces, tabs, panes }),
  };
}

/**
 * The preview's launcher catalog (`launcher.catalog`), as World's launcher
 * reads it: a harness in each readiness state, ready, logged out, not
 * installed and not checked. Synthetic, read at `observedAt`.
 */
export function worldPreviewCatalog(observedAt: number) {
  const row = (
    kind: string,
    installed: boolean | null,
    loggedIn: boolean | null,
  ) => ({
    kind,
    installed,
    logged_in: loggedIn,
    can_log_in: installed === true,
    probe: {
      source: "world-harness-probe" as const,
      state: installed === null ? ("unknown" as const) : ("ok" as const),
      reason:
        installed === null ? ("probe-failed" as const) : ("complete" as const),
      observed_at: observedAt,
    },
  });
  return {
    kinds: ["claude", "codex", "pi", "kimi", "grok"],
    skills: ["review", "release-notes", "triage"],
    readiness: [
      row("claude", true, true),
      row("codex", true, true),
      row("pi", true, false),
      row("kimi", false, null),
      row("grok", null, null),
    ],
  };
}

/**
 * The preview's colleges, as World's `world.snapshot` `harnesses` publish
 * them (shared/hostHarnesses.ts) for this machine: two harnesses ready with
 * skills and MCP servers in each state the prototype's racks light, one
 * ready with skills only, one signed out and one not installed. Synthetic,
 * read at `observedAt`.
 */
export function worldPreviewHarnesses(
  observedAt: number,
): WorldHostHarnesses[] {
  const skills = (...names: string[]) =>
    names.map((name) => ({ name, source: "user" as const }));
  const server = (
    name: string,
    state: HostHarness["servers"][number]["state"],
  ) => ({ name, transport: "stdio" as const, scope: "user" as const, state });
  const row = (
    harness: string,
    state: HostHarness["state"],
    more: Partial<HostHarness> = {},
  ): HostHarness => ({
    harness,
    // Read at `observedAt`: signed in when ready, signed out when not.
    readiness:
      state === "not-installed"
        ? null
        : {
            kind: harness,
            installed: true,
            logged_in: state === "ready",
            can_log_in: true,
            probe: {
              source: "world-harness-probe",
              state: "ok",
              reason: "complete",
              observed_at: observedAt,
            },
          },
    state,
    supports: harnessSupports(harness),
    skills: [],
    servers: [],
    ...more,
  });
  return [
    {
      connection_id: connectionId(HOSTS[0]!),
      generation: 1,
      read_at: observedAt,
      harnesses: [
        row("claude", "ready", {
          skills: skills(
            "code-review",
            "frontend-design",
            "testing-strategy",
            "debug",
            "candidate-delivery",
            "herdr-world",
            "town-master",
            "security-review",
            "pdf",
          ),
          servers: [
            server("github", "enabled"),
            server("playwright", "enabled"),
            server("postgres", "needs-approval"),
            server("slack", "not-attachable"),
          ],
        }),
        row("codex", "ready", {
          skills: skills(
            "code-review",
            "herdr-world",
            "candidate-delivery",
            "debug",
            "simplify",
          ),
          servers: [
            server("github", "enabled"),
            server("sentry", "needs-sign-in"),
            server("postgres", "enabled"),
          ],
        }),
        row("pi", "ready", {
          skills: skills("herdr-world", "debug", "deep-research"),
        }),
        row("kimi", "logged-out"),
        row("grok", "not-installed"),
      ],
    },
  ];
}

/** The asking and blocked desks, with where each one's agent sits. */
function waiting() {
  return HOSTS.filter((host) => !host.stale).flatMap((host) =>
    host.rooms.flatMap((room) =>
      room.desks
        .filter((desk) => desk.ask || desk.allow)
        .map((desk) => ({
          desk,
          connectionId: connectionId(host),
          paneId: `${workspaceId(host, room)}-${desk.name}-p0`,
        })),
    ),
  );
}

/**
 * The preview's questions, as World's asks store holds them (worldAsks.ts):
 * the prototype's two, asked minutes before the page loaded, each from its
 * agent's terminal.
 */
export function worldPreviewAsks(loadedAt: number): WorldAsk[] {
  return waiting().flatMap(({ desk, connectionId, paneId }) =>
    desk.ask
      ? [
          {
            id: `scene-ask-${desk.name}`,
            at: loadedAt - desk.ask.minutesAgo * MINUTE,
            actor: {
              label: desk.name,
              name: desk.name,
              verified: true,
              connection_id: connectionId,
              pane_id: paneId,
              agent: desk.harness ?? "claude",
            },
            question: desk.ask.question,
            options: desk.ask.options,
            owner_only: false,
          },
        ]
      : [],
  );
}

/**
 * What a blocked agent's terminal shows: its harness asking to run a command,
 * with Allow once first, by pane.
 */
export function worldPreviewScreens(): ReadonlyMap<string, string> {
  return new Map(
    waiting().flatMap(({ desk, paneId }) =>
      desk.allow
        ? [
            [
              paneId,
              [
                `Bash command: ${desk.allow.command}`,
                `Run in ${desk.allow.where}?`,
                "❯ 1. Yes, allow once",
                "  2. Yes, and don't ask again for this command",
                "  3. No, tell the agent what to do",
                "",
                "Esc to cancel",
              ].join("\n"),
            ] as const,
          ]
        : [],
    ),
  );
}

/** The preview's hosts, identical on every call. */
export function worldPreviewConnections(
  loadedAt?: number,
): WorldRuntimeConnection[] {
  return HOSTS.map((host, index) => connection(host, index, loadedAt));
}

const MINUTE = 60_000;

/**
 * Who needs you in the preview, as World publishes it (`needs_you`,
 * worldNeedsYou.ts): every agent waiting for a person on a host still in
 * reach, in host order. An agent with an open ask is that ask; a blocked or
 * out-of-fuel agent is blocked, its words the scene's pane reads
 * (sceneRuntime.ts).
 */
export function worldPreviewNeedsYou(
  connections: readonly WorldRuntimeConnection[],
  asks: readonly WorldAsk[] = [],
): WorldNeedsYou {
  const entries: WorldNeedsYou["entries"] = [];
  const byConnection: Record<string, { asks: number; blocked: number }> = {};
  for (const connection of connections) {
    if (connection.stale) continue;
    for (const pane of connection.snapshot?.panes ?? []) {
      if (pane.agent_status !== "blocked") continue;
      const where = {
        connectionId: connection.connectionId,
        paneId: pane.pane_id,
      };
      const ask = asks.find(
        (one) =>
          one.actor.connection_id === where.connectionId &&
          one.actor.pane_id === where.paneId,
      );
      entries.push(
        ask
          ? { kind: "ask", askId: ask.id, at: ask.at, pane: where }
          : { kind: "blocked", pane: where },
      );
      const counts = (byConnection[connection.connectionId] ??= {
        asks: 0,
        blocked: 0,
      });
      if (ask) counts.asks += 1;
      else counts.blocked += 1;
    }
  }
  return { entries, count: entries.length, byConnection };
}

/**
 * How the preview groups its hosts, as the service publishes it
 * (`host_grouping`, shared/hostGrouping.ts): Studio is this machine, so its
 * rooms stand on the home island with the civic places; every other host is
 * a machine of its own. World is still reading Buildbox's reach.
 */
export function worldPreviewGrouping(): HostGrouping {
  const grouping = deriveHostGrouping(
    HOSTS.map((host, index) => ({
      id: connectionId(host),
      label: host.name,
      runtime: "herdr" as const,
      machine: index === 0 ? "local" : `ssh:${host.name}.example`,
      endpoint: connectionId(host),
      writable: !host.stale,
      isDefault: index === 0,
    })),
    undefined,
    (id) => HOSTS.some((host) => connectionId(host) === id && host.stale),
  );
  // World is still reading Buildbox's reach while its herdr-core connects,
  // so the World view shows its bridge being built (port-56).
  return {
    ...grouping,
    groups: grouping.groups.map((group) =>
      group.members[0]?.connection_id === "scene-buildbox"
        ? {
            ...group,
            reach: {
              connection_id: "scene-buildbox",
              generation: 1,
              route: "command" as const,
              state: "reading" as const,
            },
          }
        : group,
    ),
  };
}

/**
 * The machines the preview publishes beside its topology, as the service's
 * `world.snapshot` `hosts` (server/src/world/host-snapshots.ts): Studio is
 * this machine; Buildbox's herdr-core is still connecting, so its bridge
 * shows both runtimes' lanes; the Pi lab is out of reach; and Edge, a
 * machine with no runtime installed, is an island with no rooms whose gate
 * offers Herdr.
 */
export function worldPreviewHostRecords(): unknown[] {
  const runtime = (
    host: string,
    fields: {
      kind?: string;
      state?: string;
      stale?: boolean;
      id?: string;
    } = {},
  ) => ({
    connection_id: fields.id ?? `scene-${host}`,
    kind: fields.kind ?? "herdr",
    version: "0.9.3",
    installed: true,
    state: fields.state ?? "ready",
    generation: 1,
    stale: fields.stale ?? false,
    actionable: (fields.state ?? "ready") === "ready" && !fields.stale,
  });
  const machine = (
    name: string,
    state: string,
    runtimes: unknown[],
    extra: Record<string, unknown> = {},
  ) => ({
    host_id: `host-${name}`,
    label: name,
    type: name === "studio" ? "local" : "ssh",
    state,
    connection_ids: runtimes.map(
      (each) => (each as { connection_id: string }).connection_id,
    ),
    runtimes,
    installable_runtimes: [],
    ...extra,
  });
  return [
    machine("studio", "ready", [runtime("studio")]),
    machine("buildbox", "degraded", [
      runtime("buildbox"),
      runtime("buildbox", {
        id: "scene-buildbox-core",
        kind: "herdr-core",
        state: "connecting",
      }),
    ]),
    machine("atlas", "ready", [runtime("atlas")]),
    machine("pi-lab", "unavailable", [
      runtime("pi-lab", { state: "reconnecting", stale: true }),
    ]),
    machine("edge", "empty", [], {
      installable_runtimes: [{ kind: "herdr", label: "Herdr" }],
    }),
  ];
}

/**
 * The prototype's fuel readings: Claude at 62% of its five hours and 39% of
 * its week, Codex at 28% and 56%, and Codex on Atlas out of fuel until its
 * week resets. Hosts with no reading say so.
 */
export function worldPreviewLimits(now: number): UsageLimit[] {
  const window = (minutes: number, used: number, resetsIn: number) => ({
    window_minutes: minutes,
    used_percent: used,
    resets_at: now + resetsIn * MINUTE,
  });
  const reading = (
    host: string,
    harness: UsageLimit["harness"],
    fields: Partial<UsageLimit>,
  ): UsageLimit => ({
    connection_id: `scene-${host}`,
    connection_generation: 1,
    harness,
    state: "available",
    source: harness === "claude" ? "claude-status-line" : "codex-session-log",
    reason: null,
    observed_at: now - 3 * MINUTE,
    windows: [],
    reached: null,
    needs_sign_in: false,
    ...fields,
  });
  const claude = [window(300, 62, 110), window(10_080, 39, 4 * 1_440)];
  const codex = [window(300, 28, 190), window(10_080, 56, 2 * 1_440)];
  return [
    reading("studio", "claude", { windows: claude }),
    reading("studio", "codex", { windows: codex }),
    reading("buildbox", "claude", { windows: claude }),
    reading("buildbox", "codex", { windows: codex }),
    reading("atlas", "claude", { windows: claude }),
    reading("atlas", "codex", {
      reached: { window_minutes: 10_080, resets_at: now + 2 * 1_440 * MINUTE },
    }),
    reading("pi-lab", "claude", {
      state: "missing",
      source: null,
      observed_at: null,
    }),
  ];
}

/**
 * The preview's profiles as World publishes them: the Town master the
 * prototype's open Town hall shows, held by the Studio's checkout agent (a
 * Town master is any terminal the owner chooses). No launch profiles.
 */
export function worldPreviewProfiles(): WorldProfiles {
  const studio = HOSTS[0]!;
  const room = studio.rooms[0]!;
  return {
    town_master: {
      connection_id: connectionId(studio),
      terminal_id: `${workspaceId(studio, room)}-${room.desks[0]!.name}-term0`,
    },
    agents: [],
  };
}

/** The rooms' chosen colours, as World's colour store keys them. */
export function worldPreviewColours(): Record<string, TerminalColor> {
  const colours: Record<string, TerminalColor> = {};
  for (const host of HOSTS)
    for (const room of host.rooms)
      if (room.colour)
        colours[
          workspaceColorKey(connectionId(host), workspaceId(host, room))
        ] = room.colour;
  return colours;
}

/**
 * The preview's bin as World's bin service lists it: two agents waiting at
 * their island's stop, and the bus between trips.
 */
export function worldPreviewBin(epoch: string) {
  const entries = BINNED.flatMap((tabId) => {
    const host = HOSTS.find((each) => tabId.startsWith(`${each.name}-`))!;
    const room = host.rooms.find((each) =>
      tabId.startsWith(`${workspaceId(host, each)}-`),
    )!;
    return [
      {
        id: `bin-${tabId}`,
        connection_id: connectionId(host),
        connection_generation: 1,
        workspace_id: workspaceId(host, room),
        tab_id: tabId,
        pane_id: `${tabId}-p0`,
        terminal_id: `${tabId}-term0`,
        label: tabId.slice(workspaceId(host, room).length + 1),
        view: "world",
        riding: false,
        preserve_tab: false,
      },
    ];
  });
  return {
    epoch,
    revision: 1,
    entries,
    closing: [],
    outcomes: [],
    bus: {
      speed_kmh: 18,
      route_m: 0,
      trip_ms: 0,
      elapsed_ms: null,
      next_ms: 45_000,
      next_route_m: 1_200,
      next_trip_ms: 240_000,
      stopped: false,
    },
  };
}

installPreviewScene({
  worldPreviewAsks,
  worldPreviewBin,
  worldPreviewCatalog,
  worldPreviewColours,
  worldPreviewConnections,
  worldPreviewGrouping,
  worldPreviewHarnesses,
  worldPreviewHostRecords,
  worldPreviewLimits,
  worldPreviewNeedsYou,
  worldPreviewProfiles,
  worldPreviewScreens,
});
