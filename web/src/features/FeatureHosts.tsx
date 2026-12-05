import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import type { WorldLeafObject, WorldObject } from "../world/worldObject";
import type { DeskRevealResult } from "../world/deskReveal";
import type { SpatialViewProps } from "../world/spatial/spatialView";
import type { BinView } from "../../../shared/bin";
import * as discovered from "./index.gen";

/**
 * What every view feature receives. A view that declares `spatial: true`
 * also receives SpatialViewProps, as Town does.
 */
type ViewSlotProps = {
  world: WorldObject;
  aggregate?: WorldObject;
  onOpen(id: string): Promise<void>;
  onReveal?: (leaf: WorldLeafObject) => Promise<DeskRevealResult>;
  reading?: string | null;
  onPreview?: ((id: string) => Promise<void>) | null;
  onCloseReading?: () => void;
} & Partial<SpatialViewProps>;

/**
 * Named places in the World shell where features mount, and the props each
 * slot passes. A feature's `mount.tsx` exports `{id, slot, order, Host}`;
 * `bun run features:generate` lists it in index.gen.ts.
 */
export type FeatureSlotProps = {
  /**
   * The view-neutral stage slot every spatial view hosts (the runtime setup
   * offer and the Town master): in Town, in town-stage before the canvas,
   * preserving host order; no DOM wrapper.
   */
  stage: { world: WorldObject; aggregate: WorldObject };
  /** Inside the shell's existing view loading and failure boundaries. */
  view: ViewSlotProps;
  /** After sounds and before the launcher, whichever view is open. */
  editors: { world: WorldObject; onLaunch(profileId: string): void };
  /** Beside the launcher in AgentDialogs, whichever view is open. */
  dialogs: {
    world: WorldObject;
    /** Opens a launched terminal once World's snapshot shows it. */
    onOpen(terminal: {
      connectionId: string;
      runtimeGeneration: number;
      terminalId: string;
    }): void;
  };
};
export type FeatureSlot = keyof FeatureSlotProps;

type ViewOptions = {
  label: string;
  Icon: LucideIcon;
  reveal?: boolean;
  binOrigin?: BinView;
  greeting?: boolean;
  /**
   * A spatial view: it receives SpatialViewProps and hosts the stage slot,
   * and the shell treats it as it treats Town (world-view design D1).
   */
  spatial?: boolean;
  /** False keeps the view out of the phone's navigation (reached by address). */
  phone?: boolean;
  /**
   * Whether the view opens at the root, unknown paths and invalid view
   * values; asked once per page load (worldViewRouting.ts). Town opens when
   * no view claims it.
   */
  opensFirst?: () => boolean;
};

export type WebFeature = {
  [S in FeatureSlot]: {
    id: S extends "view" ? Extract<Declared, { slot: S }>["id"] : string;
    slot: S;
    order: number;
    Host: ComponentType<FeatureSlotProps[S]>;
  } & (S extends "view" ? ViewOptions : object);
}[FeatureSlot];

// Compile-time: every discovered module that declares a Host is a WebFeature.
type Declared = Extract<
  (typeof discovered)[keyof typeof discovered],
  { Host: unknown }
>;
const _declared: WebFeature[] = [] as Declared[];
void _declared;

/**
 * One slot's features, by order and then id. Modules without a Host (the
 * testing probe) are ignored; a duplicate id is refused.
 */
export function featuresIn<S extends FeatureSlot>(
  slot: S,
  modules: readonly object[] = Object.values(discovered),
) {
  const features = modules.filter(
    (module): module is WebFeature => "Host" in module,
  );
  const ids = new Set<string>();
  for (const { id } of features) {
    if (ids.has(id)) throw new Error(`Duplicate web feature: ${id}`);
    ids.add(id);
  }
  return features
    .filter(
      (feature): feature is Extract<WebFeature, { slot: S }> =>
        feature.slot === slot,
    )
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
}

/** Renders every feature Host declared for `slot`. */
export function FeatureHosts<S extends FeatureSlot>({
  slot,
  ...props
}: { slot: S } & FeatureSlotProps[S]) {
  return featuresIn(slot).map(({ id, Host }) => {
    const SlotHost = Host as ComponentType<FeatureSlotProps[S]>;
    const slotProps = props as unknown as FeatureSlotProps[S];
    return <SlotHost key={id} {...slotProps} />;
  });
}
