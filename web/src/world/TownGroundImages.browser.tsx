import { paintTownGroundPlan } from "./town/townPaint";
import { townWildPlan, townSeaPlan } from "./town/townGroundPlan";
import {
  prepareTownGroundImages,
  townGroundImage,
  type TownGroundImage,
} from "./town/townGroundImages";

async function check() {
  await prepareTownGroundImages();
  const mismatches: string[] = [];
  const exported: Record<string, string> = {};
  for (const [kind, plan] of [
    ["wild", townWildPlan()],
    ["sea", townSeaPlan()],
    ["quay", townSeaPlan(true)],
  ] as const) {
    const expected = paintTownGroundPlan(plan),
      actual = townGroundImage(kind as TownGroundImage);
    if (actual.width !== expected.width || actual.height !== expected.height)
      throw new Error(`Wrong ${kind} dimensions`);
    if (new URL(location.href).searchParams.has("export"))
      exported[kind] = expected.toDataURL("image/png").split(",")[1]!;
    const a = actual
      .getContext("2d")!
      .getImageData(0, 0, actual.width, actual.height).data;
    const b = expected
      .getContext("2d")!
      .getImageData(0, 0, expected.width, expected.height).data;
    if (a.some((value, i) => value !== b[i])) mismatches.push(kind);
  }
  const before = townGroundImage("wild");
  await prepareTownGroundImages();
  return { mismatches, exported, reused: before === townGroundImage("wild") };
}
void check()
  .then((result) =>
    fetch("/result", { method: "POST", body: JSON.stringify(result) }),
  )
  .catch((error) =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify({ error: String(error) }),
    }),
  );
