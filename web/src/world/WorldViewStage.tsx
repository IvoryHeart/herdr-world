import {
  type ComponentProps,
  type ComponentType,
  memo,
  type ReactNode,
  Suspense,
} from "react";
import { lazyWithReload } from "../lazyWithReload";
import type { FeatureSlotProps } from "../features/FeatureHosts";
import { KeptCodeView as KeptCodeViewHost } from "./code/KeptCodeView";
import type { WorldObject } from "./worldObject";
import type { WorldView } from "./worldViewRouting";

const TownView = lazyWithReload("world-town", () => import("./TownView"));
const BoardView = lazyWithReload("world-board", () => import("./BoardView"));
const WorldViewErrorBoundary = lazyWithReload("world-view-boundary", () =>
  import("./WorldViewErrorBoundary").then((module) => ({
    default: module.WorldViewErrorBoundary,
  })),
);
const KeptCodeView = memo(KeptCodeViewHost);

type Town = ComponentProps<typeof TownView>;
type Board = ComponentProps<typeof BoardView>;
type Desk = FeatureSlotProps["view"];
type Code = ComponentProps<typeof KeptCodeView>;

export type WorldViewStageProps = {
  view: WorldView;
  shown: boolean;
  ViewHost: ComponentType<Desk> | undefined;
  /**
   * The feature view is spatial (the World view): it gets Town's spatial
   * props and the presented World, and hosts the stage slot.
   */
  spatial: boolean;
  /** The view-neutral stage slot, the same element while the World is. */
  stage: ReactNode;
  onGoToTown: () => void;
  world: WorldObject;
  aggregate: WorldObject;
  presentedWorld: WorldObject;
  selectedId: string | null;
  /** The open agents' node ids: the same array while that set is unchanged. */
  conversationNodeIds: readonly string[];
  townConversations: Town["floatingTerminals"];
  /** The agent the Desk's docked reading pane shows, or null. */
  reading: Desk["reading"];
  toolbarPortal: Town["toolbarPortal"];
  onOpen: Desk["onOpen"] & Board["onOpen"];
  onReveal: Desk["onReveal"];
  onPreview: Desk["onPreview"];
  onCloseReading: Desk["onCloseReading"];
  onSelect: Town["onSelect"] & Board["onSelect"];
  onOpenInspectorView: Town["onOpenInspectorView"] & Code["onOpenAgent"];
  onOpenFiles: Board["onOpenFiles"];
  onOpenTerminal: Town["onOpenTerminal"] & Code["onOpenTerminal"];
  onCloseInspector: NonNullable<Desk["onCloseInspector"]>;
  onNodeAnchorsChange: Town["onConversationNodeAnchorsChange"] &
    Board["onNodeAnchorsChange"];
};

function ViewLoading({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={<div className="world-view-loading">Loading {name}…</div>}
    >
      <WorldViewErrorBoundary>{children}</WorldViewErrorBoundary>
    </Suspense>
  );
}

// One memoized branch per view, given only the props that view uses: what
// another view shows (Town's open agents, Board's selection) never renders it.
const DeskStage = memo(function DeskStage({
  ViewHost,
  ...props
}: Desk & { ViewHost: ComponentType<Desk> }) {
  return (
    <ViewLoading name="view">
      <ViewHost {...props} />
    </ViewLoading>
  );
});
const TownStage = memo(function TownStage(props: Town) {
  return (
    <ViewLoading name="Town">
      <TownView {...props} />
    </ViewLoading>
  );
});
const BoardStage = memo(function BoardStage(props: Board) {
  return (
    <ViewLoading name="Board">
      <BoardView {...props} />
    </ViewLoading>
  );
});

/**
 * The World view under the windows: Desk, Town, Board, a spatial feature
 * view (the World view) or the kept Code view.
 * Each view renders only when what it shows changes (the World, the
 * selection, the open agents it marks), never because an agent window
 * opened, moved or streamed (#634).
 */
export const WorldViewStage = memo(function WorldViewStage({
  view,
  shown,
  ViewHost,
  spatial,
  stage,
  onGoToTown,
  world,
  aggregate,
  presentedWorld,
  selectedId,
  conversationNodeIds,
  townConversations,
  reading,
  toolbarPortal,
  onOpen,
  onReveal,
  onPreview,
  onCloseReading,
  onSelect,
  onOpenInspectorView,
  onOpenFiles,
  onOpenTerminal,
  onCloseInspector,
  onNodeAnchorsChange,
}: WorldViewStageProps) {
  return (
    <section className="world-view-stage" aria-label={`${view} view`}>
      {!shown ? null : ViewHost ? (
        spatial ? (
          <DeskStage
            key={view}
            ViewHost={ViewHost}
            world={presentedWorld}
            aggregate={aggregate}
            onOpen={onOpen}
            onReveal={onReveal}
            reading={reading}
            onPreview={onPreview}
            onCloseReading={onCloseReading}
            toolbarPortal={toolbarPortal}
            selectedId={selectedId}
            onSelect={onSelect}
            onOpenInspectorView={onOpenInspectorView}
            onOpenTerminal={onOpenTerminal}
            onCloseInspector={onCloseInspector}
            floatingTerminals={townConversations}
            onConversationNodeAnchorsChange={onNodeAnchorsChange}
            onGoToTown={onGoToTown}
            stage={stage}
          />
        ) : (
          <DeskStage
            key={view}
            ViewHost={ViewHost}
            world={world}
            aggregate={aggregate}
            onOpen={onOpen}
            onReveal={onReveal}
            reading={reading}
            onPreview={onPreview}
            onCloseReading={onCloseReading}
          />
        )
      ) : view === "town" ? (
        <TownStage
          world={presentedWorld}
          aggregate={aggregate}
          onOpenInspectorView={onOpenInspectorView}
          toolbarPortal={toolbarPortal}
          selectedId={selectedId}
          onSelect={onSelect}
          floatingTerminals={townConversations}
          onConversationNodeAnchorsChange={onNodeAnchorsChange}
          onOpenTerminal={onOpenTerminal}
        />
      ) : view === "board" ? (
        <BoardStage
          world={presentedWorld}
          toolbarPortal={toolbarPortal}
          selectedId={selectedId}
          conversationNodeIds={conversationNodeIds}
          onSelect={onSelect}
          onOpen={onOpen}
          onOpenFiles={onOpenFiles}
          onNodeAnchorsChange={onNodeAnchorsChange}
        />
      ) : null}
      <KeptCodeView
        shown={view === "code" && shown}
        world={world}
        onOpenAgent={onOpenInspectorView}
        onOpenTerminal={onOpenTerminal}
      />
    </section>
  );
});
