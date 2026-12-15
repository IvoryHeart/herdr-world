import { useState } from "react";
import { createRoot } from "react-dom/client";
import { agentStatus } from "../../../../shared/agentStatus";
import type { HostGrouping } from "../../../../shared/hostGrouping";
import type { PublishedShare } from "../../../../shared/shareGrants";
import { bridge } from "../../api";
import { AgentChat } from "../../components/AgentChat";
import { activateTerminalComposerDraftScope } from "../../terminalComposer";
import type { Pane } from "../../types";
import { CoreTerminalWatch } from "../CoreTerminalWatch";
import { type WorldRuntimeState, worldRuntimeStore } from "../runtimeStore";
import { clock as fixtureTime } from "../testing/installTestClock";
import { presentTestFrame } from "../testing/testClock";
import { ShareDriveGuard } from "./ShareDriveGuard";
import { SharedContainersPanel } from "./SharedContainersPanel";
import { ShareTaskListView } from "./ShareTaskList";
import {
  drivenBy,
  driversOf,
  me,
  other,
  runningIn,
  tasksOf,
} from "./shareDrive.fixture";
import {
  boxInvite,
  groupedBox,
  INVITE,
  KEY_PRINT,
  offered,
  received,
  revoked,
} from "./shareGrant.fixture";
import { task } from "./shareTask.fixture";
import {
  fakeClient,
  listing,
  publishedInventory,
  running,
} from "./sharing.fixture";
import "../../styles/tokens.css";
import "../../styles/base.css";
import "../../styles/vendor.css";
import "../../components/IntegrationsSettings.css";
import "../windows/windows.css";

// The share screens on synthetic published data, for a real browser: the
// Containers panel (invite, accept, permissions, revoke), the task list
// (Start agent, Help with this) and the driving bar over a chat and a
// terminal. `?scene=` names one; `?open=` the dialog to open in it. The page
// reports what it found to /result and holds no data of its own.

const failures: string[] = [];
const check = (condition: boolean, message: string) => {
  if (!condition) failures.push(message);
};
window.addEventListener("error", (event) =>
  failures.push(String(event.error ?? event.message)),
);
const query = new URL(location.href).searchParams;
const scene = query.get("scene") ?? "panel";
const open = query.get("open");

const demoBox = {
  ...running,
  id: "def456",
  name: "herdr-world-share-demo-box",
  shareId: "demo-box",
};
const SHARES: PublishedShare[] = [
  { ...offered, share_id: "demo-box" },
  {
    ...received,
    share_id: "studio-box",
    scopes: ["join", ...received.scopes],
    login_key: KEY_PRINT,
    host_key: KEY_PRINT,
    problem: "Their World can't be reached now.",
  },
  { ...revoked, share_id: "old-box" },
];
const HOSTS: HostGrouping = {
  grouping: "machine",
  hosts: groupedBox.hosts,
  groups: [],
  endpoints: [],
};

/** The replica every share view reads, with the slices this scene publishes. */
function publish(slices: Partial<WorldRuntimeState>) {
  const state = { ...worldRuntimeStore.get(), ...slices };
  Object.assign(worldRuntimeStore, {
    get: () => state,
    subscribe: () => () => {},
  });
}

const click = async (label: string) => {
  const dialog = document.querySelector('[role="dialog"]');
  const found = [...(dialog ?? document).querySelectorAll("button")].find(
    (button) =>
      button.getAttribute("aria-label") === label ||
      button.textContent?.trim() === label,
  );
  check(!!found, `a "${label}" button`);
  found?.click();
  await presentTestFrame(fixtureTime);
};

const REFUSAL =
  "Tailscale is signed out on this computer. Sign in to Tailscale, then try again.";

/** Types into a field the way a person does, so React's own handlers see it. */
const type = async (label: string, value: string) => {
  const field = document.querySelector<HTMLInputElement>(
    `[aria-label="${label}"]`,
  );
  check(!!field, `a "${label}" field`);
  const set = field
    ? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")
        ?.set
    : undefined;
  set?.call(field, value);
  field?.dispatchEvent(new Event("input", { bubbles: true }));
  await presentTestFrame(fixtureTime);
};

async function panel() {
  publish({
    shares: SHARES,
    hostGrouping: HOSTS,
    shareInvite: boxInvite,
    // The containers as World published them; the panel shows only these.
    shareContainers: publishedInventory([running, demoBox]),
  });
  // World answers a share command with the invitation, or refuses it.
  Object.assign(bridge, {
    call: async (method: string) =>
      method === "world.shares.invite"
        ? { invite: INVITE }
        : open === "refused"
          ? { id: "c", state: "refused", detail: REFUSAL }
          : { id: "c", state: "stored", uid: offered.uid, invite: INVITE },
  });
  const { client } = fakeClient({
    list: async () => listing([running, demoBox]),
  });
  createRoot(root).render(
    <div style={{ maxWidth: 760, padding: 12 }}>
      <SharedContainersPanel client={client} />
    </div>,
  );
  await fixtureTime.until(
    () => !!document.querySelector(".share-item"),
    "the shares are listed",
  );
  const labels: Record<string, string> = {
    invite: "Invite a person…",
    accept: "Accept an invitation…",
    show: "Show invitation",
    scopes: "Permissions…",
    revoke: "Revoke…",
  };
  if (open && labels[open]) await click(labels[open]);
  if (open === "invited" || open === "refused") {
    await click("Invite a person…");
    await type("Their Tailscale login", "dev-b@example.com");
    await click("Invite");
  }
  if (open === "focus") await focusJourney();
  if (open === "revoke") {
    const radios = document.querySelectorAll<HTMLInputElement>(
      '[name="share-ending"]',
    );
    radios[1]?.click();
    await presentTestFrame(fixtureTime);
  }
}

/**
 * Focus in a share dialog opened from the keyboard: a field the person moves
 * to at once keeps focus through the dialog's own focus retries, and Escape,
 * Cancel and a successful Accept each give focus back to the opener.
 */
async function focusJourney() {
  const opener = () =>
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Accept an invitation…",
    ) ?? null;
  const dialog = () =>
    document.querySelector<HTMLElement>('[role="dialog"].share-dialog');
  const openByKeyboard = async () => {
    opener()?.focus();
    opener()?.click();
    // React renders the dialog in a microtask; no timer or frame has run.
    await Promise.resolve();
    const field = document.querySelector<HTMLInputElement>(
      '[aria-label="Expected from"]',
    );
    check(!!field, "the dialog opened before any retry");
    // The person moves to the second field before any retry has run.
    field?.focus();
    await fixtureTime.advance(500);
    check(
      document.activeElement?.getAttribute("aria-label") === "Expected from",
      `the field chosen early keeps focus (focus is on ${document.activeElement?.outerHTML.slice(0, 80)})`,
    );
  };
  const returned = async (how: string) => {
    await presentTestFrame(fixtureTime);
    check(!dialog(), `${how} closes the dialog`);
    check(
      !!opener() && document.activeElement === opener(),
      `${how} returns focus to the opener`,
    );
  };
  await openByKeyboard();
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await returned("Escape");
  await openByKeyboard();
  await click("Cancel");
  await returned("Cancel");
  await openByKeyboard();
  await type("Invitation", INVITE);
  await type("Expected from", "dev-a@example.com");
  await click("Accept");
  await returned("A successful Accept");
}

async function tasks() {
  const helped = task("t-bbbb2222", {
    title: "Review the build script",
    owner: other,
    helpers: [me],
  });
  const going = task("t-cccc3333", {
    title: "Write the release notes",
    run: { by: me, help: false, startedAt: 1, terminal: "term-3" },
  });
  const tasksList = task("t-aaaa1111", {
    title: "Fix the login form",
    body: "The form loses what was typed after a failed sign in.",
  });
  const ports = {
    commands: {
      start: async () => ({
        outcome: { status: "started" as const, terminalId: "term-9" },
      }),
    },
    client: fakeClient().client,
    readToken: async () => ({ set: true }),
  };
  createRoot(root).render(
    <div style={{ maxWidth: 520, padding: 12 }}>
      <ShareTaskListView
        published={tasksOf([tasksList, helped, going])}
        connectionId="box"
        pending={new Map()}
        commands={{
          create: async () => null,
          offer: async () => null,
          change: async () => null,
        }}
        runs={{
          ports,
          rooms: [{ id: "room-1", name: "main" }],
          terminals: new Map([["term-3", () => {}]]),
        }}
      />
    </div>,
  );
  await presentTestFrame(fixtureTime);
  if (open === "start") await click("Start agent on “Fix the login form”");
  if (open === "help") await click("Help with “Review the build script”");
  await presentTestFrame(fixtureTime);
}

/** A shared container's agent in Chat: nobody drives it yet, so Drive is offered. */
async function chat() {
  publish({
    shareTasks: tasksOf([runningIn("p")]),
    shareDrivers: driversOf(),
  });
  activateTerminalComposerDraftScope("spaces", 3, [
    { connectionId: "box", connectionGeneration: 4 },
  ]);
  Object.assign(bridge, {
    connection: () => ({
      connectionId: "box",
      generation: 4,
      serverRuntimeGeneration: null,
      isCurrent: () => true,
      acceptsServerGeneration: () => true,
      call: async (method: string) =>
        method.startsWith("agent_conversation.") && method.endsWith("latest")
          ? CONVERSATION
          : method.startsWith("agent_history.get")
            ? HISTORY
            : { ok: true },
    }),
    onControl: () => () => {},
  });
  const pane: Pane = {
    pane_id: "p",
    terminal_id: "terminal",
    workspace_id: "Example",
    tab_id: "tab",
    focused: true,
    agent: "claude",
    agent_status: "idle",
    status: agentStatus("idle"),
    runtime: "herdr-core",
    revision: 1,
  };
  createRoot(root).render(
    <div style={{ display: "flex", height: "100vh" }}>
      <AgentChat
        pane={pane}
        active
        onOpenTerminal={() => {}}
        onClose={() => {}}
      />
    </div>,
  );
  await fixtureTime.until(
    () => !!document.querySelector(".world-share-drive"),
    "the driving bar shows over Chat",
  );
  check(
    !document.querySelector(".agent-history-chat textarea"),
    "Chat shows no composer while this person is not driving",
  );
}

/** A shared container's plain shell: Dev B drives it, so it reads and takes no keys. */
async function terminal() {
  publish({
    shareTasks: tasksOf([]),
    shareDrivers: driversOf([drivenBy(other, { terminal: "term-1" })]),
  });
  Object.assign(bridge, {
    call: async (method: string, params: Record<string, unknown> = {}) =>
      method === "world.core.watch"
        ? {
            stream: String(params.stream),
            grid: { cols: 80, rows: 24 },
            moved_from: null,
          }
        : { ok: true },
    onStatus: () => () => {},
  });
  function Shell() {
    const [target] = useState({
      connectionId: "box",
      generation: 4,
      address: "term-1",
    });
    return (
      <div
        style={{ height: "100vh", display: "flex", flexDirection: "column" }}
      >
        <ShareDriveGuard
          target={{ connectionId: "box", terminal: "term-1", agent: false }}
        >
          {(gate) => (
            <CoreTerminalWatch target={target} title="shell" gate={gate} />
          )}
        </ShareDriveGuard>
      </div>
    );
  }
  createRoot(root).render(<Shell />);
  await fixtureTime.until(
    () => !!document.querySelector(".world-share-drive"),
    "the driving bar shows with the terminal",
  );
}

const CONVERSATION = {
  conversation_version: 1,
  pane_id: "p",
  agent: "claude",
  agent_status: "idle",
  session_binding: "reported",
  session_fingerprint: "a".repeat(64),
  session_label: "claude session shown",
  status: "ok",
  unavailable: null,
  messages: [
    {
      id: "u1",
      role: "user",
      kind: "message",
      text: "Fix the login form.",
      sent_at: "2026-10-22T09:00:00Z",
    },
    {
      id: "a1",
      role: "assistant",
      kind: "message",
      text: "I fixed it and added a test.",
      sent_at: "2026-10-22T09:00:05Z",
    },
  ],
  latest: null,
};
const HISTORY = {
  history_version: 2,
  mode: "snapshot",
  cursor: { epoch: "fixture", revision: 1 },
  window_limit: 200,
  agent: "claude",
  pane_id: "p",
  workspace_id: "Example",
  tab_id: "tab",
  updated_at: "2026-10-22T09:00:00Z",
  path: "",
  entries: CONVERSATION.messages.map(({ id, role, text, sent_at }) => ({
    id,
    role,
    kind: "message",
    text,
    sent_at,
  })),
};

const root = document.body.appendChild(document.createElement("div"));
const meta = document.head.appendChild(document.createElement("meta"));
meta.name = "viewport";
meta.content = "width=device-width, initial-scale=1";

const scenes: Record<string, () => Promise<void>> = {
  panel,
  tasks,
  chat,
  terminal,
};

(async () => {
  try {
    const run = scenes[scene];
    check(!!run, `a scene named ${scene}`);
    await run?.();
    await presentTestFrame(fixtureTime);
    check(
      document.documentElement.scrollWidth <= innerWidth,
      `the page fits ${innerWidth}px wide (it is ${document.documentElement.scrollWidth})`,
    );
  } catch (error) {
    failures.push(String(error));
  }
  await fetch("/result", { method: "POST", body: JSON.stringify(failures) });
})();
