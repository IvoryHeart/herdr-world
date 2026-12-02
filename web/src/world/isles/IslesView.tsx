import { useEffect, useMemo, useRef } from "react";
import { clock } from "../../clock";
import { useLayoutPreferences } from "../../layoutPreferences";
import {
  createOfficeProjector,
  TOWN_PRESENTATION_BOUNDS,
} from "../herdrOfficeProjection";
import { worldRuntimeStore } from "../runtimeStore";
import { createTownBuildings } from "../spatial/hostGroups";
import {
  type ArchipelagoLayout,
  archipelagoKey,
  islandInputs,
  islandsShown,
  layoutIslands,
} from "../spatial/islands";
import { useHostGrouping } from "../useHostGroups";
import { islesStage } from "./islesStage";
import type { IslesViewProps } from "./IslesGate";
import "./isles.css";

type Props = IslesViewProps & {
  /** The context was lost and did not come back. */
  onLost(): void;
};

/**
 * The World view's scene (world-view design D1–D5): the archipelago laid
 * out from the aggregate's published groups, with the Hosts filter's
 * islands shown, on the page's one stage. This module and everything it
 * imports load in the view's lazy chunk with three.js.
 */
export default function IslesView({ world, aggregate, onLost }: Props) {
  // The World view reads Town's office projection: keep it prepared.
  useEffect(() => worldRuntimeStore.retainView("town"), []);
  const grouping = useHostGrouping();
  const { mobile } = useLayoutPreferences();
  const project = useMemo(
    () => createOfficeProjector(TOWN_PRESENTATION_BOUNDS),
    [],
  );
  const buildings = useMemo(() => createTownBuildings(), []);
  const source = aggregate ?? world;
  const office = useMemo(
    () => buildings(project(source, clock.now(), null), grouping),
    [buildings, project, source, grouping],
  );
  const layout = useMemo(
    () => layoutIslands(islandInputs(office, grouping)),
    [office, grouping],
  );
  const shownConnections = useMemo(
    () => new Set(world.hosts.map((host) => host.connection.connectionId)),
    [world.hosts],
  );
  const visible = useMemo(
    () => islandsShown(office, shownConnections),
    [office, shownConnections],
  );
  return (
    <IslesStageView
      layout={layout}
      visible={visible}
      phone={mobile}
      onLost={onLost}
    />
  );
}

/**
 * @internal Exported for the scale lane's page.
 * The stage on screen: attached while shown, detached (and kept) when
 * another view is in front. Test pages render it with their own layout.
 */
export function IslesStageView({
  layout,
  visible,
  phone,
  onLost,
}: {
  layout: ArchipelagoLayout;
  visible: ReadonlySet<string>;
  phone: boolean;
  onLost(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lost = useRef(onLost);
  lost.current = onLost;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const stage = islesStage();
    // No context after all: the gate's fallback, not the view's error.
    if (!stage) return lost.current();
    stage.attach(element, { phone, onLost: () => lost.current() });
    return () => stage.detach();
  }, [phone]);
  // Only a change on screen reaches the stage, not every World revision.
  const key = archipelagoKey(layout, visible);
  const shown = useRef({ layout, visible });
  shown.current = { layout, visible };
  useEffect(() => {
    islesStage()?.show(shown.current.layout, shown.current.visible);
  }, [key]);
  return (
    <div
      ref={ref}
      className="isles-stage"
      role="img"
      aria-label={`World: ${layout.islands.length} ${layout.islands.length === 1 ? "island" : "islands"}`}
    />
  );
}
