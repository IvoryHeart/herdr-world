import { clock as fixtureTime } from "../world/testing/installTestClock";
import { useRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { __storeTesting, store } from "../store";
import type { Pane } from "../types";
import type { ManagedWindowControls } from "../world/windows/WindowControls";
import { WindowControls } from "../world/windows/WindowControls";
import type { InspectorView } from "../workspaceResource";
import { InspectorPaneMap } from "./InspectorPaneMap";
import { useInspectorBarFit } from "./useInspectorBarFit";
import { useInspectorWindowBack } from "./InspectorWindowBack";
import { WorkspaceInspectorAgentIdentity } from "./WorkspaceInspectorAgentIdentity";
import {
  WorkspaceInspectorTabs,
  WorkspaceInspectorViewSelect,
} from "./WorkspaceInspectorViewSelect";
import "../styles/tokens.css";
import "../styles/base.css";
import "../world/worldFonts.css";
import "./WorkspaceInspectorFrame.css";
import "./WorkspaceInspectorHost.css";
import "./InspectorPaneMap.css";
import "../world/windows/windows.css";
import "../world/windows/WorldLayout.css";

/*
 * An agent window's name stays readable at every width its bar can take
 * (owner report 12-17: a wide window squeezed "FirstMate" to "F"). The
 * views' labels, then the views themselves, give way first: the name keeps
 * at least its first ten characters and an ellipsis, or all of it, unless
 * nothing that can give way is left (the narrowest windows). Two-pane
 * desks add the pane switcher glyph (#1846); the Town skin's pixel letters
 * are wider. Every name is invented.
 */

const failures: string[] = [];
const advance = () => fixtureTime.advance(20);

const panes: Pane[] = (["w1:p1", "w1:p2"] as const).map((pane_id, index) => ({
  pane_id,
  terminal_id: `terminal-${index + 1}`,
  workspace_id: "w1",
  tab_id: "w1:t1",
  cwd: "/repo",
  focused: index === 0,
  agent: "claude",
  agent_name: index ? "reviewer" : "lead",
  name: index ? "reviewer" : "lead",
  agent_status: "idle",
  status: "idle" as const,
  revision: 1,
}));
__storeTesting.replaceState({
  ...store.get(),
  status: "connected",
  catalogueReady: true,
  activeConnectionId: "local",
  connectionGeneration: 1,
  serverRuntimeGeneration: 1,
  lastRefresh: 1,
  selectedPaneId: "w1:p1",
  panes,
});

const portrait =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="44"><rect width="32" height="44" fill="#4a7"/></svg>',
  );

const noop = () => {};
const controls: ManagedWindowControls = {
  maximized: false,
  compact: false,
  onMinimize: noop,
  onMaximize: noop,
  onClose: noop,
  onSnap: noop,
  onFit: noop,
  onFloat: noop,
  back: { label: "Back" },
};

function Bar({
  name,
  width,
  view,
  glyph,
  town,
  mobile = false,
}: {
  name: string;
  width: number;
  view: InspectorView;
  glyph: boolean;
  town: boolean;
  mobile?: boolean;
}) {
  const headRef = useRef<HTMLElement>(null);
  const { crowded, viewsInMenu, viewMenu, backRoom, barData } =
    useInspectorBarFit({
      headRef,
      windowControls: controls,
      hostWidth: width,
      mobile,
      view,
      backWanted: view !== "history",
    });
  const { barBack, barControls } = useInspectorWindowBack(controls, {
    shown: true,
    innerPanel: view !== "history",
    barRoom: backRoom,
    onView: noop,
  });
  return (
    <div
      className={`world-managed-window ${town ? "is-town-skin" : ""}`}
      style={{ width }}
    >
      <aside className="workspace-inspector" data-view={view}>
        <header
          ref={headRef}
          className="workspace-inspector-head"
          data-views-in-menu={viewsInMenu ? "" : undefined}
          {...barData}
        >
          {barBack}
          <WorkspaceInspectorAgentIdentity
            context={{
              kind: "agent",
              label: name,
              agent: "claude",
              stateLabel: "Idle",
              statusTone: "idle",
              locationLabel: "example-repo · main",
              ...(town ? { portrait } : {}),
            }}
            paneMap={
              glyph ? (
                <InspectorPaneMap
                  connectionId="local"
                  workspaceId="w1"
                  tabId="w1:t1"
                  tabLabel="Pair"
                  tabPanes={panes}
                  selectedPaneId="w1:p1"
                  onSelect={noop}
                />
              ) : undefined
            }
            location={
              <span className="workspace-inspector-where">
                example-repo · main
              </span>
            }
          />
          {viewMenu ? (
            <WorkspaceInspectorViewSelect
              value={view}
              views={["history", "terminal", "files", "changes"]}
              historyAvailable
              bar={!mobile}
              onChange={noop}
            />
          ) : null}
          <WorkspaceInspectorTabs
            hidden={viewMenu}
            view={view}
            shown={{
              history: true,
              terminal: true,
              files: true,
              changes: true,
            }}
            historyAvailable
            changeCount={0}
            refs={{ history: null, terminal: null, files: null, changes: null }}
            onViewChange={noop}
            onKeyDown={noop}
          />
          {barControls ? (
            <WindowControls
              // As WorkspaceInspectorHost: a crowded or phone bar's maximize
              // joins ⋯.
              controls={
                viewsInMenu || mobile
                  ? { ...barControls, narrow: crowded || mobile }
                  : barControls
              }
              label="Inspector window"
            />
          ) : null}
        </header>
      </aside>
    </div>
  );
}

/** The name shows its first ten characters and an ellipsis, or all of it. */
function checkName(host: HTMLElement, where: string) {
  const name = host.querySelector<HTMLElement>(
    ".workspace-inspector-agent-identity > .workspace-inspector-checkout",
  );
  const head = host.querySelector<HTMLElement>(".workspace-inspector-head");
  if (!name || !head) {
    failures.push(`${where}: the bar lost its name`);
    return;
  }
  const text = name.textContent ?? "";
  const full = name.scrollWidth;
  const readable = Math.min(full, Math.floor((full / text.length) * 10));
  // What shows of it: up to its own box, the identity's edge and the next
  // control in the bar, whichever comes first.
  const identity = name.parentElement!;
  const next = identity.nextElementSibling as HTMLElement | null;
  const box = name.getBoundingClientRect();
  const right = Math.min(
    box.left + name.clientWidth,
    identity.getBoundingClientRect().right,
    next && next.getClientRects().length
      ? next.getBoundingClientRect().left
      : Infinity,
  );
  const shown = Math.floor(right - box.left);
  // Short of that, only what cannot give way is left beside it: the view
  // menu, the pane switcher glyph and the window's Back, ⋯, Minimize and
  // Close. The tabs, their labels, Back to chat and Maximize went first.
  const optional = [
    ...head.querySelectorAll<HTMLElement>(
      '[role="tab"], .workspace-inspector-back-to-chat, [aria-label^="Maximize"]',
    ),
  ].filter((element) => element.getClientRects().length > 0);
  if (shown < readable - 1 && optional.length)
    failures.push(
      `${where}: "${text}" shows ${shown}px of the ${readable}px it needs while the bar keeps ${optional
        .map((element) => element.getAttribute("aria-label"))
        .join(", ")}`,
    );
  // The views (their labels, then the tabs) give way to Back to chat, never
  // the other way round.
  const tabShown = [...head.querySelectorAll<HTMLElement>('[role="tab"]')].some(
    (tab) => tab.getClientRects().length > 0,
  );
  if (
    where.includes(" terminal ") &&
    tabShown &&
    !head.querySelector(".workspace-inspector-back-to-chat")
  )
    failures.push(
      `${where}: the views stay in the bar while Back to chat is in ⋯`,
    );
  if (head.scrollWidth > head.clientWidth + 1)
    failures.push(
      `${where}: the bar's content is ${head.scrollWidth}px in ${head.clientWidth}px`,
    );
}

async function run() {
  await document.fonts.ready;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const widths = [
    220, 280, 320, 360, 400, 480, 560, 600, 640, 660, 700, 760, 820, 900, 1100,
  ];
  // A window widens, narrows and jumps (a drag or a snap): the bar decides
  // from where it was.
  for (const town of [false, true])
    for (const glyph of [false, true])
      for (const view of ["history", "terminal"] as const)
        for (const name of ["FirstMate", "release-coordinator"])
          for (const [width, way] of [
            ...widths.map((width) => [width, "widening"] as const),
            ...[...widths]
              .reverse()
              .map((width) => [width, "narrowing"] as const),
            ...widths.flatMap((width) => [
              [320, "before a jump"] as const,
              [width, "after a jump from 320px"] as const,
            ]),
          ]) {
            const where = `${town ? "Town" : "plain"}${glyph ? " two-pane" : ""} ${view} "${name}" at ${width}px ${way}`;
            flushSync(() =>
              root.render(
                <Bar
                  name={name}
                  width={width}
                  view={view}
                  glyph={glyph}
                  town={town}
                />,
              ),
            );
            for (let frame = 0; frame < 4; frame++) await advance();
            checkName(host, where);
          }
  // A phone's window: its views stay in the view menu. On Terminal its pane
  // strip also switches panes, so the glyph gives way to Back to chat.
  for (const town of [false, true])
    for (const view of ["history", "terminal"] as const)
      for (const name of ["FirstMate", "release-coordinator"])
        for (const width of [360, 390, 412, 430]) {
          const where = `phone ${town ? "Town " : ""}two-pane ${view} "${name}" at ${width}px`;
          flushSync(() =>
            root.render(
              <Bar
                name={name}
                width={width}
                view={view}
                glyph
                town={town}
                mobile
              />,
            ),
          );
          for (let frame = 0; frame < 4; frame++) await advance();
          checkName(host, where);
          const head = host.querySelector<HTMLElement>(
            ".workspace-inspector-head",
          )!;
          const glyphShown = !!host.querySelector<HTMLElement>(
            ".inspector-pane-map-glyph",
          )?.offsetWidth;
          if (view === "history" && !glyphShown)
            failures.push(`${where}: Chat hides the pane switcher`);
          if (
            view === "terminal" &&
            width >= 412 &&
            !head.querySelector(".workspace-inspector-back-to-chat")
          )
            failures.push(
              `${where}: Back to chat left the bar (glyph ${glyphShown ? "shown" : "hidden"})`,
            );
        }
  // The labels show where they fit beside a readable name.
  flushSync(() =>
    root.render(
      <Bar name="FirstMate" width={1100} view="history" glyph town />,
    ),
  );
  for (let frame = 0; frame < 4; frame++) await advance();
  const label = host.querySelector<HTMLElement>(
    ".workspace-inspector-tab-label",
  );
  if (!label || label.getClientRects().length === 0)
    failures.push("a 1100px Town window hides its view labels");
  root.unmount();
}

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify(failures.slice(0, 30)),
    }),
  );
