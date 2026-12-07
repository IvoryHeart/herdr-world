import { beginTownStartup, releaseTownStartup } from "./townStartup";
import { useAssistantShow } from "./useAssistantShow";
import { useSpacesCore } from "./useSpacesCore";
import { useWorldAsks } from "./worldAsks";
import { WORLD_SHOW_TOWN_EVENT } from "./spatial/placeRequest";
import "./world.css";
import "./windows/WorldLayout.css";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowLeft, View } from "lucide-react";
import { useLayoutPreferences } from "../layoutPreferences";
import App, { type WorkspaceSurfaceSelection } from "../App";
import { worldLocalStorage } from "../browserStorage";
import {
  WINDOW_ARRANGEMENT_CHOICES,
  type WindowArrangementControl,
} from "../components/WindowArrangementMenu";
import type { CommandExtension } from "../components/CommandCombobox";
import { shortcutMatches } from "../shortcutPreferences";
import { store, useStoreSelector } from "../store";
import { followPublishedUiSettings } from "../store/uiSettings";
import {
  type InspectorView,
  resourceScopeForWorkspace,
  WORKSPACE_INSPECTOR_CLOSE_EVENT,
  writeInspectorPreferences,
} from "../workspaceResource";
import { coreAuthorityFrom, provideFloatShellAuthority } from "./floatShell";
import { worldRuntimeStore } from "./runtimeStore";
import type { WorldObjectNode } from "./worldObject";
import {
  currentFoundationWorld,
  FoundationStartupRelease,
  FoundationWorldOpen,
  WithFoundationWorld,
} from "./foundationWorld";
import { useHostsFilter } from "./hostsFilter";
import { HostsControl, selectedHostCount } from "./HostsControl";
import { useHostGrouping } from "./useHostGroups";
import {
  installRuntimeGroupingControl,
  pinThroughWorld,
} from "./worldCommands";
import { uploadLegacyPins } from "./worldPins";
import { uploadLegacyAgentOrder } from "./worldAgentOrder";
import { worldHosts } from "../worldHosts";
import { lazyWithReload } from "../lazyWithReload";
import { useSpacesTabWindowArrangement } from "./useSpacesTabWindowArrangement";
import {
  PresentedWorldStatus,
  WorldTopbarStatus,
} from "../features/setup/WorldStatus";
import {
  retainWorldInspectorConversations,
  worldInspectorWindowId,
  type WorldInspectorConversation,
} from "./worldTerminalPresentation";
import { takeTownSectionLink } from "./town/townSectionLink";
import {
  type WorldView,
  WORLD_VIEWS,
  WORLD_VIEW_PATHS,
  worldViewFromPath,
  worldPathNeedsCanonical,
  initialView,
  leaveDefaultOpening,
  isSpatialView,
  parseWorldView,
} from "./worldViewRouting";
import {
  dispatchWorldInspectorRequest,
  focusWorldNode,
  activateWorldNodeHost,
} from "./worldInspectorSelection";
import {
  isBackPending,
  pushRoute,
  stepBack,
  useSystemBack,
} from "../systemBack";
import { closeTopLayer } from "../layerStack";
import "./worldFonts.css";
import { WorldMobileNav, worldViewLabel } from "./WorldMobileNav";
import { WorldViewPicker } from "./WorldViewPicker";
import { HelpPanelHost } from "../help/HelpPanelHost";
import { applyWhatsNewSwitch } from "../help/greetingNews";
import {
  openWorldFind,
  openWorldFindHere,
  withWorldViews,
  worldFindGroup,
  worldLeafColorTarget,
} from "./worldCommandBox";
import { useTerminalColors } from "./useTerminalColors";
import { worldFinder } from "./worldFinder";
import type { WorldSearchResult } from "./worldSearch";
import { townLandmarkResults } from "./town/townSearch";
import {
  townSectionResult,
  townSectionResultChosen,
  townSectionResults,
} from "./town/townSectionSearch";
import { townSectionsNow, townSectionsShown } from "./town/townSections";
import { terminalColor } from "./terminalColor";
import { NeedsYouCounter } from "./NeedsYouTab";
import { needsYouAskKey, needsYouInTopbar, openNeedsYou } from "./needsYou";
import { openMemoryLibrary } from "./memory/memoryEvents";
import { subscribeLibrary } from "./memory/memoryTargets";
import { WorldControlPlane } from "./WorldControlPlane";
import { SpacesCoreTerminal } from "./SpacesCoreTerminal";
import { spacesCoreStrip, spacesCoreStripStep } from "./spacesCore";
import { SpacesCoreStrip } from "./SpacesCoreStrip";
import { coreSpacesLeaf, worldFindOpenReason } from "./worldCommandBox";
import {
  WorldPanelsContext,
  useWorldPanelRegistry,
} from "./windows/WorldPanel";
import { EMPTY_VISUAL_ACTION_EXTENSION } from "./worldControlPlaneContract";

const WorldNavigator = lazyWithReload("world-navigator", () =>
  import("./deferredShell").then((module) => ({
    default: module.WorldNavigator,
  })),
);

export default function WorldFoundationApp() {
  // A section link (`/town/<place>?host=<host id>`) opens its building on
  // that host's section and leaves the address as `/town`.
  useState(takeTownSectionLink);
  useState(() => {
    if (initialView() === "town") beginTownStartup();
    return null;
  });

  useWorldAsks();
  const [view, setViewState] = useState<WorldView>(initialView);
  useEffect(() => {
    if (view !== "town") releaseTownStartup();
  }, [view]);
  // The `?whatsNewSince=` testing switch leaves the address before anything
  // reads it (help/whatsNew.ts).
  useState(applyWhatsNewSwitch);
  const { mobile } = useLayoutPreferences();
  const creationIntentRevision = useRef(0);
  const spaces = useSpacesTabWindowArrangement(view === "spaces");
  const [visualView, setVisualView] = useState<Exclude<WorldView, "spaces">>(
    () => {
      const initial = initialView();
      return initial === "spaces" ? "town" : initial;
    },
  );
  const [topbarPortal, setTopbarPortal] = useState<HTMLElement | null>(null);
  const [zenActive, setZenActive] = useState(false);
  const [topbarToolbarHost, setTopbarToolbarHost] =
    useState<HTMLDivElement | null>(null);
  const [zenToolbarHost, setZenToolbarHost] = useState<HTMLDivElement | null>(
    null,
  );
  // Zen, World's default, parks the topbar off screen, so the view's search
  // moves into the Zen dock while Zen is on.
  const viewToolbarPortal =
    zenActive && zenToolbarHost ? zenToolbarHost : topbarToolbarHost;
  const [visualActionExtension, setVisualActionExtension] =
    useState<CommandExtension>(EMPTY_VISUAL_ACTION_EXTENSION);
  const [visualArrangementControl, setVisualArrangementControl] = useState<
    WindowArrangementControl | undefined
  >();
  const [inspectorConversations, setInspectorConversations] = useState<
    WorldInspectorConversation[]
  >([]);
  const [activeInspectorWindowId, setActiveInspectorWindowId] = useState<
    string | null
  >(null);
  const [dockedInspectorId, setDockedInspectorId] = useState<string | null>(
    null,
  );
  // The herdr-core terminal Spaces shows in place of a Herdr tab (#1329).
  const {
    shown: spacesCore,
    reveals: terminalReveals,
    reveal: revealSpacesTerminal,
    show: showCoreInSpaces,
    choose: chooseSpacesCore,
    close: closeSpacesCore,
  } = useSpacesCore();
  const [inspectorTerminalPortals, setInspectorTerminalPortals] = useState<
    Record<string, HTMLDivElement | null>
  >({});
  const workspaceSurfaceSelectionRef = useRef<
    ((selection: WorkspaceSurfaceSelection) => Promise<boolean>) | null
  >(null);
  useAssistantShow(workspaceSurfaceSelectionRef);
  const inspectorPaneFocusRef = useRef<
    ((windowId: string, paneId: string) => void) | null
  >(null);
  const registerWorkspaceSurfaceSelection = useCallback(
    (
      handler:
        | ((selection: WorkspaceSurfaceSelection) => Promise<boolean>)
        | null,
    ) => {
      workspaceSurfaceSelectionRef.current = handler;
    },
    [],
  );
  // The mounted view's presented World reaches only the top bar's status.
  const [presentedStatus] = useState(() => new PresentedWorldStatus());
  const hosts = useStoreSelector(worldHosts);
  const hostGrouping = useHostGrouping();
  const catalogueReady = useStoreSelector(
    (snapshot) => snapshot.catalogueReady,
  );
  const hostsFilter = useHostsFilter(hosts, catalogueReady);

  const conversationStatus = useStoreSelector((snapshot) => snapshot.status);
  const workspaceSurfaceInspectorConversation = inspectorConversations.find(
    (conversation) =>
      worldInspectorWindowId(conversation) === activeInspectorWindowId,
  );
  const changeWorkspaceSurfaceInspectorView = useCallback(
    (nextView: InspectorView) => {
      const conversation = workspaceSurfaceInspectorConversation;
      if (!conversation?.availableViews.includes(nextView)) return;
      creationIntentRevision.current++;
      setInspectorConversations((current) =>
        current.map((candidate) =>
          worldInspectorWindowId(candidate) ===
          worldInspectorWindowId(conversation)
            ? { ...candidate, view: nextView }
            : candidate,
        ),
      );
      const workspace = store
        .getConnection(conversation.connectionId)
        .workspaces.find(
          (candidate) => candidate.workspace_id === conversation.workspaceId,
        );
      if (!workspace) return;
      writeInspectorPreferences(worldLocalStorage, {
        scope: resourceScopeForWorkspace(conversation.connectionId, workspace),
        open: true,
        view: nextView,
        availableViews: conversation.availableViews,
        dock: conversation.dock,
        size: conversation.size,
        expanded: conversation.expanded,
        ...(conversation.paneId ? { originPaneId: conversation.paneId } : {}),
      });
    },
    [workspaceSurfaceInspectorConversation],
  );

  useLayoutEffect(() => {
    if (conversationStatus !== "connected" || !catalogueReady) return;
    // Windows of every current host stay, a herdr-core host's included.
    const lease = hosts.map((host) => ({
      connectionId: host.id,
      runtimeGeneration: host.generation,
    }));
    const retained = retainWorldInspectorConversations(
      inspectorConversations,
      lease,
    );
    if (retained.length === inspectorConversations.length) return;
    const retainedIds = new Set(retained.map(worldInspectorWindowId));
    setInspectorConversations(retained);
    setDockedInspectorId((current) =>
      current && retainedIds.has(current) ? current : null,
    );
    setInspectorTerminalPortals((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([nodeId]) => retainedIds.has(nodeId)),
      ),
    );
  }, [catalogueReady, hosts, conversationStatus, inspectorConversations]);

  useEffect(() => {
    // The shell and views present the focused host's variant of the World.
    worldRuntimeStore.presentSelectionFrom(
      () => store.get().activeConnectionId,
    );
    worldRuntimeStore.start();
    // Preferences arrive in the same publication as topology.
    const offSettings = followPublishedUiSettings(worldRuntimeStore);
    // Settings' "Group runtimes" reads and changes the published grouping.
    installRuntimeGroupingControl();
    // Pins this browser kept before World held them go to World once.
    const offLegacyPins = uploadLegacyPins(pinThroughWorld);
    // So does the manual agent order Spaces kept in this browser.
    const offLegacyAgentOrder = uploadLegacyAgentOrder();
    // Open again in a core float shell takes authority from this read model.
    const offFloat = provideFloatShellAuthority(
      coreAuthorityFrom(worldRuntimeStore),
    );
    return () => {
      offFloat();
      offLegacyPins();
      offLegacyAgentOrder();
      offSettings();
      worldRuntimeStore.stop();
    };
  }, []);

  // The view on <html> too, for surfaces portaled to <body> (the phone's
  // Needs you sheet). `body:has(.world-foundation-shell[data-view])` would
  // restyle the page on every DOM change, typing included (#1231).
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-world-view", view);
    return () => root.removeAttribute("data-world-view");
  }, [view]);

  useEffect(() => {
    // The root, retired views (/office, /graph, /tree) and unknown paths
    // show their view's canonical address; Back does not return to them.
    if (worldPathNeedsCanonical(window.location.pathname)) {
      const url = new URL(window.location.href);
      url.pathname = WORLD_VIEW_PATHS[view];
      window.history.replaceState(window.history.state, "", url);
    }
    const onPopState = () => {
      leaveDefaultOpening();
      const next = worldViewFromPath(window.location.pathname);
      setViewState(next);
      if (next !== "spaces") setVisualView(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [view]);

  const setView = (next: WorldView, replace = false) => {
    leaveDefaultOpening();
    setViewState(next);
    if (next !== "spaces") setVisualView(next);
    // While our own Back traverses, the location is stale: always record the
    // route so the traversal cannot land on another view.
    if (
      window.location.pathname !== WORLD_VIEW_PATHS[next] ||
      (!replace && isBackPending())
    ) {
      const url = new URL(window.location.href);
      url.pathname = WORLD_VIEW_PATHS[next];
      // Records the route it came from, so an on-screen Back can return
      // through history instead of adding the route again.
      const state = { herdrFrom: window.location.pathname };
      if (replace) window.history.replaceState({}, "", url);
      else pushRoute(state, url);
    }
    if (next === "spaces") {
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    }
  };

  // A Town place another view opens (Board's Apartments opening the
  // observatory, requestTownPlace) shows Town first.
  const showTown = useRef(() => {});
  showTown.current = () => {
    if (view !== "town") setView("town");
  };
  useEffect(() => {
    const show = () => showTown.current();
    window.addEventListener(WORLD_SHOW_TOWN_EVENT, show);
    return () => window.removeEventListener(WORLD_SHOW_TOWN_EVENT, show);
  }, []);

  // World's one search (#1329, #1355, #1356): the whole World object, in
  // every view, on every connected host whatever the Hosts filter shows.
  // Choosing a find goes to it in the current view, as clicking it there does
  // (Town flies to it and Board pans to its card, and each selects it when
  // chosen again); the row's second
  // action (Shift+Enter) opens its terminal in the current view, whichever
  // runtime runs it: an Inspector window through the shared admission the
  // World navigator uses, or in Spaces its terminal there. The box never
  // changes the view. Where the view cannot show it, choosing opens it.
  const terminalColors = useTerminalColors();
  // Only the views that draw World's nodes can show one; Code and Spaces can't.
  const spatial = isSpatialView(view);
  const showNode =
    spatial || view === "board" || view === "desk"
      ? visualActionExtension.showNode
      : undefined;
  // The search the spatial views (Town) and Board light as it is typed
  // (worldFinder.ts).
  const lights = spatial || view === "board";
  // A view change ends the search the last view showed.
  useEffect(() => () => worldFinder.end(), [view]);
  const finderSearch = useMemo(
    () => ({
      seed: () => {
        const running = worldFinder.get();
        return running?.view === view ? running.query : "";
      },
      change: (query: string) => {
        if (lights) worldFinder.type(view, query);
      },
      closed: () => worldFinder.closed(),
    }),
    [view, lights],
  );
  const chosenAgain = (result: WorldSearchResult) => {
    const running = worldFinder.get();
    return running?.view === view && running.chosen?.result.id === result.id;
  };
  // Choosing a find in search and `herdr-world open` (#1383) land in the
  // same place: both open a node through this one path.
  const openFound = (node: WorldObjectNode, opens?: InspectorView) =>
    view !== "spaces"
      ? openWorldFindHere(
          node,
          {
            openWindow: async (target, inspector) =>
              (await workspaceSurfaceSelectionRef.current?.({
                connectionId: target.connectionId,
                runtimeGeneration: target.runtimeGeneration,
                workspaceId: target.workspaceId,
                ...(target.paneId ? { paneId: target.paneId } : {}),
                ...(inspector ? { view: inspector } : {}),
              })) ?? false,
            notify: (message, detail) =>
              store.notify({ kind: "error", message, detail }),
          },
          opens,
        )
      : openWorldFind(node, {
          activateSpacesTarget: async (target) => {
            const opened = await store.activateQualifiedSpacesTarget(target);
            if (opened) closeSpacesCore();
            return opened;
          },
          activateHost: async (host) => {
            await activateWorldNodeHost(host);
            closeSpacesCore();
          },
          openCoreInSpaces: (leaf) => {
            showCoreInSpaces(leaf);
            return true;
          },
          goToSpaces: () => {
            setView("spaces");
            revealSpacesTerminal();
          },
          notify: (message, detail) =>
            store.notify({ kind: "error", message, detail }),
        });
  // A find reads the World current when it runs: every connected host's
  // (searched whatever Hosts shows) and the hosts Hosts shows.
  const worldFind = (search: string, from: number) => {
    const fullWorld = currentFoundationWorld(hostsFilter.ids).full;
    // The per-host buildings' sections the Hosts filter shows (2.7).
    const sections = townSectionsShown(townSectionsNow(), hostsFilter.ids);
    const shows = (nodeId: string) =>
      currentFoundationWorld(hostsFilter.ids).shown.nodeById.has(nodeId);
    return worldFindGroup(
      fullWorld,
      search,
      {
        open: (node) => void openFound(node),
        opensHere: view !== "spaces",
        ...(showNode
          ? {
              go: {
                shows: (node) => shows(node.id),
                // On a map (Town, Board) the first choice keeps the list
                // open; choosing the same find again closes it and opens its
                // Inspector. Desk has no map and opens at once.
                stays: lights
                  ? (result) =>
                      !townSectionResult(result) &&
                      !(chosenAgain(result) && shows(result.nodeId))
                  : undefined,
                run: (result) => {
                  // A section's result opens its building on that host.
                  if (townSectionResultChosen(result, sections)) return;
                  const again = chosenAgain(result);
                  if (lights) worldFinder.choose(view, search, result);
                  // Town flies to it on its map (useTownSearch), Board pans
                  // to its card (useBoardSearch), and each selects it when it
                  // is chosen again, as `/` did; Desk selects it at once. A
                  // landmark has no node to select.
                  if ((!lights || again) && shows(result.nodeId))
                    showNode(result.nodeId);
                },
              },
            }
          : {}),
        ...(view === "spaces" ? {} : { opensNote: "Opens its window here" }),
        ...(spatial
          ? {
              extra: (query: string) => [
                ...townLandmarkResults(query),
                ...townSectionResults(sections, query),
              ],
            }
          : {}),
        colorOf: (leaf) =>
          terminalColor(terminalColors, worldLeafColorTarget(fullWorld, leaf)),
      },
      from,
    );
  };

  // Panel windows (Town's summary and the like) beside the Inspectors.
  const panelRegistry = useWorldPanelRegistry();
  const canReturnToView =
    mobile &&
    view !== "spaces" &&
    inspectorConversations.length > 0 &&
    visualArrangementControl &&
    !visualArrangementControl.disabledReasons["close-all"];
  const showNeedsYouCounter = needsYouInTopbar({
    view,
    mobile,
    zen: zenActive,
    detail: Boolean(canReturnToView),
  });
  const returnLabel = `Back to ${view[0].toUpperCase()}${view.slice(1)}`;
  // The phone's Back gesture leaves a terminal for the scene, like the button.
  useSystemBack(
    Boolean(canReturnToView),
    () => {
      creationIntentRevision.current++;
      visualArrangementControl?.onSelect("close-all");
    },
    "screen",
  );
  // Spaces' Back first closes an open menu or sheet, like the phone's Back.
  // Then it undoes the in-app navigation that opened Spaces, so the next
  // system Back does not reopen it. Opened directly, it replaces itself.
  const leaveSpaces = () => {
    // A Back already traversing takes this press; a second would leave.
    if (isBackPending() || closeTopLayer() || stepBack()) return;
    const from = (window.history.state as { herdrFrom?: unknown } | null)
      ?.herdrFrom;
    if (from === WORLD_VIEW_PATHS[visualView]) window.history.back();
    else setView(visualView, true);
  };
  const activeArrangementControl =
    view === "spaces" ? spaces.arrangementControl : visualArrangementControl;
  useEffect(() => {
    if (!activeArrangementControl) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.keyCode === 229 ||
        document.querySelector(
          '.modal-backdrop, .command-popover, .context-menu, .pane-jump-backdrop, [role="menu"]',
        )
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        !target.closest(".xterm") &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      )
        return;
      const choice = WINDOW_ARRANGEMENT_CHOICES.find(({ shortcutId }) =>
        shortcutId ? shortcutMatches(event, shortcutId) : false,
      );
      if (!choice) return;
      event.preventDefault();
      event.stopPropagation();
      if (!activeArrangementControl.disabledReasons[choice.command])
        activeArrangementControl.onSelect(choice.command);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [activeArrangementControl]);

  const hostsControl = {
    connections: hosts,
    ids: hostsFilter.ids,
    explanation: hostsFilter.explanation,
    onChange: hostsFilter.setIds,
  };
  return (
    <div
      className="world-foundation-shell"
      data-view={view}
      data-zen={zenActive ? "" : undefined}
    >
      <div className="world-topbar-host" ref={setTopbarPortal} />
      <FoundationStartupRelease
        catalogueReady={catalogueReady}
        hostCount={hosts.length}
        hostIds={hostsFilter.ids}
      />
      {/* `herdr-world open` and its links (#1383) show one part of World here. */}
      <FoundationWorldOpen
        view={view}
        setView={setView}
        openFound={openFound}
        openQuestion={(askId) => openNeedsYou(needsYouAskKey(askId))}
        openMemoryLibrary={openMemoryLibrary}
        onLibraryChange={subscribeLibrary}
        notify={(kind, message, detail) =>
          store.notify({ kind, message, detail })
        }
      />
      <div className="world-spaces-layer is-active">
        <App
          operationalShortcutsEnabled={view === "spaces"}
          shellActionsEnabled
          // On a phone an open agent window's own bar replaces the topbar:
          // one bar, with Back, the views and the window's actions.
          topbarHidden={Boolean(canReturnToView)}
          // Every World view opens full-bleed: Zen with the floating view
          // picker is the default, one choice for all views, kept apart from
          // the shell's own Zen setting. On a phone, Zen covers every root
          // screen, Spaces' list included; a terminal is a detail screen and
          // keeps its own bar, with Back.
          zenScope="world"
          zenDefault
          zenOnMobile={mobile && view !== "spaces" && !canReturnToView}
          zenOnMobileList={view === "spaces"}
          renderZenControl={(exitZen) => (
            <WorldViewPicker
              view={view}
              mobile={mobile}
              onSelect={setView}
              onExitZen={exitZen}
              // The topbar's Hosts filter, one tap away in the phone's corner.
              hosts={hostsControl}
              extra={view === "spaces" ? null : <NeedsYouCounter />}
              // A phone's corner holds a spatial view's search only, clear
              // of the other views' floating controls.
              search={
                view === "spaces" || (mobile && !spatial) ? null : (
                  <div
                    className="world-view-toolbar-host"
                    ref={setZenToolbarHost}
                  />
                )
              }
            />
          )}
          onZenActiveChange={setZenActive}
          topbarPortal={topbarPortal}
          visualActionExtension={withWorldViews(
            {
              ...visualActionExtension,
              find: worldFind,
              finderSearch,
            },
            view,
            setView,
          )}
          connectionControl={<HostsControl {...hostsControl} />}
          workspaceNavigator={(onSelectionAdmitted) => (
            <WithFoundationWorld hostIds={hostsFilter.ids}>
              {({ shown }) => (
                <WorldNavigator
                  world={shown}
                  onSelect={async (node, requestedView) => {
                    if (node.kind === "host") return;
                    if (view === "spaces") {
                      // A live herdr-core terminal shows in Spaces as Cmd+K's
                      // Enter shows it (#1329); a Herdr one leaves it.
                      const coreLeaf = requestedView
                        ? undefined
                        : coreSpacesLeaf(node);
                      if (coreLeaf) {
                        showCoreInSpaces(coreLeaf);
                        onSelectionAdmitted();
                        return;
                      }
                      // A core node with no live terminal says why, as Cmd+K
                      // does; it has no Herdr host to make Spaces' own.
                      if (node.coreControl)
                        throw new Error(
                          worldFindOpenReason(node) ??
                            `${node.label} has no live terminal on herdr-core.`,
                        );
                      closeSpacesCore();
                      if (store.get().activeConnectionId !== node.connectionId)
                        await activateWorldNodeHost(node);
                      const resourceView =
                        requestedView ??
                        (node.kind === "space" ? "files" : null);
                      if (resourceView)
                        await dispatchWorldInspectorRequest(
                          node,
                          resourceView,
                          store,
                          window,
                          () => {
                            if (
                              store.get().activeConnectionId !==
                              node.connectionId
                            )
                              throw new Error(
                                "The selected host changed while it was opening",
                              );
                          },
                        );
                      else {
                        window.dispatchEvent(
                          new Event(WORKSPACE_INSPECTOR_CLOSE_EVENT),
                        );
                        await focusWorldNode(node);
                        if (
                          store.get().activeConnectionId !== node.connectionId
                        )
                          throw new Error(
                            "The selected host changed while it was opening",
                          );
                        onSelectionAdmitted();
                      }
                      return;
                    }
                    const admitted =
                      await workspaceSurfaceSelectionRef.current?.({
                        connectionId: node.connectionId,
                        runtimeGeneration: node.generation,
                        view: requestedView,
                        workspaceId:
                          node.kind === "space"
                            ? node.nativeId
                            : node.workspaceId,
                        ...(node.kind === "space"
                          ? {}
                          : { paneId: node.nativeId }),
                      });
                    if (admitted) onSelectionAdmitted();
                  }}
                />
              )}
            </WithFoundationWorld>
          )}
          primaryViewControl={
            <div className="world-topbar-control-plane">
              <label
                className="world-primary-view-select"
                title={`World view: ${view}`}
              >
                <View
                  className="world-primary-view-icon"
                  size={18}
                  aria-hidden="true"
                />
                <select
                  aria-label="World view"
                  value={view}
                  onChange={(event) =>
                    setView(parseWorldView(event.target.value))
                  }
                >
                  {WORLD_VIEWS.map((candidate) => (
                    <option key={candidate} value={candidate}>
                      {candidate[0].toUpperCase() + candidate.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              {!mobile && showNeedsYouCounter ? <NeedsYouCounter /> : null}
              {canReturnToView ? (
                <button
                  type="button"
                  className="world-back-to-view"
                  title={returnLabel}
                  aria-label={returnLabel}
                  data-layer-back
                  onClick={() => {
                    // An open menu or list above the terminal closes first;
                    // a Back already traversing takes this press.
                    if (isBackPending() || closeTopLayer()) return;
                    // Then the on-screen Back returns to the view at once,
                    // Composer or not; the phone's Back closes the Composer
                    // first.
                    creationIntentRevision.current++;
                    visualArrangementControl?.onSelect("close-all");
                  }}
                >
                  <ArrowLeft size={20} aria-hidden="true" />
                </button>
              ) : mobile && view === "spaces" ? (
                <button
                  type="button"
                  className="world-back-to-view"
                  title={`Back to ${worldViewLabel(visualView)}`}
                  aria-label={`Back to ${worldViewLabel(visualView)}`}
                  data-layer-back
                  onClick={leaveSpaces}
                >
                  <ArrowLeft size={20} aria-hidden="true" />
                </button>
              ) : mobile ? (
                <>
                  <h1 className="world-mobile-title">{worldViewLabel(view)}</h1>
                  {/* A phone's counter follows the view's name, compact. */}
                  {showNeedsYouCounter ? <NeedsYouCounter compact /> : null}
                </>
              ) : null}
              {view !== "spaces" ? (
                <>
                  <WithFoundationWorld hostIds={hostsFilter.ids}>
                    {({ runtime, shown }) => (
                      <WorldTopbarStatus
                        runtime={runtime}
                        world={shown}
                        presented={presentedStatus}
                        selectedHostLabel={
                          hostsFilter.ids === null
                            ? "All hosts"
                            : `${selectedHostCount(hosts, hostsFilter.ids, hostGrouping)} selected hosts`
                        }
                      />
                    )}
                  </WithFoundationWorld>
                  <div
                    className="world-view-toolbar-host"
                    ref={setTopbarToolbarHost}
                  />
                </>
              ) : null}
            </div>
          }
          workspaceSurface={
            <WorldPanelsContext.Provider value={panelRegistry}>
              <WorldControlPlane
                view={visualView}
                active={view !== "spaces"}
                creationIntentRevision={creationIntentRevision}
                inspectorConversations={inspectorConversations}
                dockedInspectorId={dockedInspectorId}
                onDockedInspectorIdChange={setDockedInspectorId}
                onInspectorConversationsChange={setInspectorConversations}
                onInspectorTerminalPortal={(windowId, portal) =>
                  setInspectorTerminalPortals((current) =>
                    current[windowId] === portal
                      ? current
                      : { ...current, [windowId]: portal },
                  )
                }
                onWorkspaceSurfaceSelectionReady={
                  registerWorkspaceSurfaceSelection
                }
                onInspectorPaneFocusReady={(handler) => {
                  inspectorPaneFocusRef.current = handler;
                }}
                onActiveInspectorChange={setActiveInspectorWindowId}
                onVisualArrangementControlReady={setVisualArrangementControl}
                onVisualActionExtensionReady={setVisualActionExtension}
                viewToolbarPortal={viewToolbarPortal}
                onGoToSpaces={() => setView("spaces")}
                onGoToTown={(replace) => setView("town", replace)}
                onPresentedWorldChange={presentedStatus.present}
              />
            </WorldPanelsContext.Provider>
          }
          workspaceSurfaceVisible={view !== "spaces"}
          workspaceSurfaceContext={
            view !== "spaces" ? visualActionExtension?.context : null
          }
          arrangementControl={activeArrangementControl}
          spacesTabWindows={spaces.spacesTabWindows}
          onFocusSpacesTabWindow={spaces.onFocusSpacesTabWindow}
          spacesWindowsSuspended={spaces.suspended}
          presentedSpacesTabId={
            view === "spaces" ? spaces.presentedTabId : undefined
          }
          onSelectSpacesTab={spaces.resumeTab}
          onSpacesWindowLayerReady={spaces.onSpacesWindowLayerReady}
          spacesSurface={
            view === "spaces" && spacesCore
              ? {
                  key: String(spacesCore.opened),
                  content: (
                    <WithFoundationWorld hostIds={null}>
                      {({ full }) => (
                        <SpacesCoreTerminal
                          world={full}
                          choice={spacesCore}
                          onClose={() => closeSpacesCore()}
                        />
                      )}
                    </WithFoundationWorld>
                  ),
                  // The strip of the shown core terminal's host (#1390),
                  // live from World.
                  tabs: (
                    <WithFoundationWorld hostIds={null}>
                      {({ full }) => (
                        <SpacesCoreStrip
                          groups={spacesCoreStrip(full, spacesCore)}
                          choice={spacesCore}
                          onChoose={chooseSpacesCore}
                        />
                      )}
                    </WithFoundationWorld>
                  ),
                  selectTab: (step: "previous" | "next" | number) => {
                    const next = spacesCoreStripStep(
                      spacesCoreStrip(
                        currentFoundationWorld(null).full,
                        spacesCore,
                      ),
                      spacesCore.nodeId,
                      step,
                    );
                    if (next) chooseSpacesCore(next);
                  },
                }
              : null
          }
          revealTerminal={terminalReveals}
          workspaceSurfaceInspector={
            view !== "spaces" && workspaceSurfaceInspectorConversation
              ? {
                  view: workspaceSurfaceInspectorConversation.view,
                  availableViews:
                    workspaceSurfaceInspectorConversation.availableViews,
                  onViewChange: changeWorkspaceSurfaceInspectorView,
                }
              : null
          }
          onWorkspaceSurfaceSelect={
            view !== "spaces"
              ? (selection) =>
                  workspaceSurfaceSelectionRef.current?.(selection) ??
                  Promise.resolve(false)
              : undefined
          }
          worldTerminalPresentations={
            view === "spaces"
              ? []
              : inspectorConversations.flatMap((conversation) =>
                  conversation.tabId &&
                  conversation.paneId &&
                  conversation.terminalId
                    ? [
                        {
                          ...conversation,
                          tabId: conversation.tabId,
                          paneId: conversation.paneId,
                          terminalId: conversation.terminalId,
                          autoFocus:
                            activeInspectorWindowId ===
                              worldInspectorWindowId(conversation) &&
                            !conversation.focusPending,
                          portal:
                            inspectorTerminalPortals[
                              worldInspectorWindowId(conversation)
                            ] ?? null,
                          onFocusPane: (paneId: string) =>
                            inspectorPaneFocusRef.current?.(
                              worldInspectorWindowId(conversation),
                              paneId,
                            ),
                        },
                      ]
                    : [],
                )
          }
        />
        {spaces.renderWindows}
      </div>
      <HelpPanelHost view={view} mobile={mobile} onView={setView} />
      {mobile && view !== "spaces" && !canReturnToView && !zenActive ? (
        <WorldMobileNav view={view} onSelect={setView} />
      ) : null}
    </div>
  );
}

export type { WorldView } from "./worldViewRouting";
export { parseWorldView } from "./worldViewRouting";
export { worldViewFromPath } from "./worldViewRouting";
export { visualGridArrangementStage } from "./worldInspectorGeometry";
export { visualInspectorTerminalActive } from "./worldInspectorGeometry";
export { visualInspectorArrangementStage } from "./worldInspectorGeometry";
export { fitVisualInspectorArrangementGeometry } from "./worldInspectorGeometry";
export { moveDockedInspectorGeometry } from "./worldInspectorGeometry";
export { shouldRecordVisualInspectorGeometry } from "./worldInspectorGeometry";
export { worldSelectionIsCurrent } from "./worldInspectorSelection";
export { worldNodeForWorkspaceSurfaceSelection } from "./worldInspectorSelection";
export { worldNodeForInspectorConversation } from "./worldInspectorSelection";
export { worldNodeForInspectorPaneFocus } from "./worldInspectorSelection";
export { worldIntentViews } from "./worldInspectorSelection";
export { worldInspectorContext } from "./worldInspectorSelection";
export { worldIntentInitialView } from "./worldInspectorSelection";
export { worldSnapshotPriorityForNode } from "./worldInspectorSelection";
export { hasValidSelectedConnection } from "./worldInspectorSelection";
export { chooseWorldSelectedConnection } from "./worldInspectorSelection";
export { selectedHostStatusLabel } from "./worldInspectorSelection";
export { dispatchWorldInspectorRequest } from "./worldInspectorSelection";
export { focusWorldNode } from "./worldInspectorSelection";
export { activateWorldNodeHost } from "./worldInspectorSelection";
export { reconcileObservedInspectors } from "./worldInspectorSelection";

export {
  retainWorldFloatingTerminals,
  upsertWorldFloatingTerminal,
} from "./worldTerminalPresentation";
