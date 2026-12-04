import { paintTownGroundPlan } from "./townPaint";
import { townSeaPlan, townWildPlan } from "./townGroundPlan";
import type { TownCanvas } from "./townSprites";

export type TownGroundImage = "wild" | "sea" | "quay";
let loading: Promise<void> | undefined;
const canvases = new Map<TownGroundImage, TownCanvas>();

/** Copy each fixed period's tile pixels once; reuse its canvas per page. */
export function prepareTownGroundImages() {
  return (loading ??= Promise.resolve()
    .then(() => {
      for (const [kind, plan] of [
        ["wild", townWildPlan()],
        ["sea", townSeaPlan()],
        ["quay", townSeaPlan(true)],
      ] as const)
        canvases.set(kind, paintTownGroundPlan(plan, true));
    })
    .catch((error) => {
      loading = undefined;
      throw error;
    }));
}

export function townGroundImage(kind: TownGroundImage): TownCanvas {
  const canvas = canvases.get(kind);
  if (!canvas) throw new Error("Town ground images were not prepared");
  return canvas;
}
