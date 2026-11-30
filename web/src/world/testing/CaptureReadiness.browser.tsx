import { captureClock } from "./installCaptureClock";
import { injectClock } from "../../clock";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { BoardDocumentStore } from "../board/boardDocument";
import BoardView from "../BoardView";
import { DeskBoard } from "../DeskView";
import { WorldDeskStore } from "../deskStateStore";
import { TownCanvas, type TownRoomActions } from "../town/TownCanvas";
import { buildWorldObject } from "../worldObject";
import {
  projectWorldOffice,
  TOWN_PRESENTATION_BOUNDS,
} from "../herdrOfficeProjection";
import { EMPTY_OFFICE_OBSERVABILITY } from "../officeObservability";
import { goldenConnections } from "./town-golden/scene";
import { captureReadiness } from "../useDrawReadiness";
import { bridge } from "../../api";
import { EMPTY_WORLD_SOURCES, worldSourcesStore } from "../worldSources";
import { EMPTY_SHIPYARD, shipyardStore } from "../shipyard/shipyardStore";
import "../../styles/tokens.css";
import "../../styles/base.css";
import "../world.css";
import { publishFixtureNeedsYou } from "./needsYouFixture";

// Capture tests own their observations. Live source polls or failed bridge
// requests can otherwise commit a new revision during an unrelated screenshot.
// Keep native renderer time/animation and every capture revision fence intact.
const serviceCalls: string[] = [];
const deskDocument = { revision: 1, records: [] };
const unavailableReads = new Set([
  "world.bin.list",
  "world.usage.get",
  "world.usage.analytics",
  "world.apartments.list",
  "world.focus.get",
]);
bridge.call = (async (method: string) => {
  serviceCalls.push(method);
  if (method === "world.asks.get") return { revision: 0, asks: [] };
  if (method === "world.ask.deliveries.get")
    return {
      incarnation: "capture-fixture",
      revision: 0,
      deliveries: [],
      next: null,
    };
  if (method === "world.desk.get") return deskDocument;
  if (unavailableReads.has(method)) return {}; // Stable unavailable service fixtures.
  throw new Error(`Unplanned capture fixture service call: ${method}`);
}) as typeof bridge.call;
bridge.onControl = () => () => {};
bridge.onStatus = () => () => {};
worldSourcesStore.snapshot = () => EMPTY_WORLD_SOURCES;
worldSourcesStore.subscribe = () => () => {};
shipyardStore.state = () => EMPTY_SHIPYARD;
shipyardStore.subscribe = () => () => {};

const world = buildWorldObject(goldenConnections(), "host-0");
// World's needs-you set for these hosts, as the service would publish it.
publishFixtureNeedsYou(goldenConnections(), []);
const empty = buildWorldObject([], null);
const noAction = () => {};
const unavailable = async () => "returned" as const;
const roomActions: TownRoomActions = {
  showCreateSeat: () => true,
  canCreateSeat: () => true,
  createSeatReason: () => null,
  onNewAgent: noAction,
  canCreateRoom: () => true,
  createRoomReason: () => null,
  onCreateRoom: noAction,
  addRoomState: () => ({ visible: true, enabled: true, reason: null }),
  onAddRoom: noAction,
  canRenameRoom: () => true,
  onRenameRoom: noAction,
  canCloseRoom: () => true,
  onCloseRoom: noAction,
  onChoosePanes: noAction,
  onMoveDesk: noAction,
  onMoveAgent: noAction,
  placeColor: () => null,
  onDropDesk: unavailable,
  onReorderDesk: unavailable,
  onDropAgent: unavailable,
  onGroupDesk: unavailable,
  onUngroupDesk: unavailable,
};
const board = new BoardDocumentStore({
  call: async () => ({
    version: 1,
    revision: 1,
    layout: { anchors: {}, offsets: {}, pinned: {}, folded: [] },
    notes: [],
    strings: [],
  }),
  onControl: () => noAction,
  onStatus: () => noAction,
});
const desk = new WorldDeskStore({
  call: async () => deskDocument,
  onControl: () => noAction,
  onStatus: () => noAction,
});
const client = {
  connectionId: "host-0",
  generation: 1,
  isCurrent: () => true,
  call: async () => ({}),
  onControl: () => noAction,
  onStatus: () => noAction,
};
const host = document.getElementById("root")!;
const root = createRoot(host);
function mount(view: string, blank = false) {
  const shown = blank ? empty : world;
  flushSync(() =>
    root.render(
      view === "town" ? (
        <TownCanvas
          projection={projectWorldOffice(
            shown,
            Date.now(),
            null,
            TOWN_PRESENTATION_BOUNDS,
          )}
          selectedKey={null}
          completionSeenKeys={new Set()}
          conversationTargets={[]}
          onSelect={noAction}
          onActivateAgent={noAction}
          onActivateRoom={noAction}
          roomActions={roomActions}
          selectedRoomKey={null}
          observability={EMPTY_OFFICE_OBSERVABILITY}
        />
      ) : view === "board" ? (
        <BoardView
          world={shown}
          selectedId={null}
          onSelect={noAction}
          onOpen={async () => {}}
          store={board}
        />
      ) : (
        <DeskBoard
          world={shown}
          client={client as never}
          onOpen={async () => {}}
          deskStore={desk}
        />
      ),
    ),
  );
}
function retainHiddenTown() {
  const element = document.createElement("div");
  element.style.cssText = "display:none;position:fixed;inset:0";
  document.body.append(element);
  flushSync(() =>
    createRoot(element).render(
      <TownCanvas
        projection={projectWorldOffice(
          world,
          Date.now(),
          null,
          TOWN_PRESENTATION_BOUNDS,
        )}
        selectedKey={null}
        completionSeenKeys={new Set()}
        conversationTargets={[]}
        onSelect={noAction}
        onActivateAgent={noAction}
        onActivateRoom={noAction}
        roomActions={roomActions}
        selectedRoomKey={null}
        observability={EMPTY_OFFICE_OBSERVABILITY}
      />,
    ),
  );
}
let budgetElapsed = 0;
let restoreBudgetClock: (() => void) | undefined;
const fixture = {
  serviceCalls: () => [...serviceCalls],
  async retireAfter(ms: number) {
    const before = document.documentElement.dataset.worldDrawn;
    const changed = Promise.withResolvers<void>();
    const observer = new MutationObserver(() => {
      if (document.documentElement.dataset.worldDrawn !== before)
        changed.resolve();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-world-drawn"],
    });
    // A source publishes an empty World at the appointed logical time. The
    // view and capture owner stay the same; its committed topology changes.
    const cancel = captureClock.after(ms, () => mount("town", true));
    try {
      await captureClock.advance(ms);
      // Time passing does not prove React committed: await the actual fence.
      await changed.promise;
    } finally {
      cancel();
      observer.disconnect();
    }
  },
  exhaustMaterializationBudget(enabled: boolean) {
    restoreBudgetClock?.();
    restoreBudgetClock = enabled
      ? injectClock({
          monotonic: () => captureClock.now() + (budgetElapsed += 6),
        })
      : undefined;
  },
  retainHiddenTown,
  removeAssets() {
    host
      .querySelectorAll('img[src$="never-image"]')
      .forEach((image) => image.remove());
    mount("town");
  },
  mount,
  asset(name: string) {
    const image = new Image();
    image.src = `/${name}`;
    host.querySelector(".town-shell,.board,.desk")!.append(image);
  },
  font() {
    const face = new FontFace("Capture slow font", 'url("/held-font")');
    document.fonts.add(face);
    void face.load();
  },
};
Object.assign(window, { captureFixture: fixture });
mount("town");
// React's commit precedes cold native renderer initialization. Report startup
// only after the real draw receipt, within the host's existing mounted budget;
// a CDP query must not spend its own deadline waiting for browser startup.
void captureReadiness
  .wait({
    view: "town",
    width: innerWidth,
    height: innerHeight,
    timeoutMs: 30_000,
  })
  .then(
    (receipt) =>
      fetch("/mounted", { method: "POST", body: JSON.stringify(receipt) }),
    (error) =>
      fetch("/mounted", {
        method: "POST",
        body: JSON.stringify({ error: String(error) }),
      }),
  );
