import { useEffect, useMemo } from "react";
import { bridge } from "../../api";
import { worldLocalStorage } from "../../browserStorage";
import { store } from "../../store";
import {
  OFFICE_PREFERENCES_KEY,
  forgetLegacyTownMaster,
  legacyTownMaster,
  readOfficePreferences,
  restoreLegacyTownMaster,
} from "../officePreferences";
import { DEVTOOLS } from "../devtools/flag";
import type { WorldObject } from "../worldObject";

type StoragePort = Pick<Storage, "getItem" | "setItem">;
/** World's answer to an uploaded name (server/src/rpc/world.ts). */
type LegacyOutcome = "assigned" | "held" | "invalid" | "unmatched";

/**
 * Upload this browser's retired Town master name once (world-one-object
 * 12.1). World picks the one current agent with that name and never replaces
 * a holder; the browser matches nothing itself. The name is consumed before
 * it is sent, so an uncertain write never replays after a reload, and put
 * back only when World found no single agent for it yet.
 */
export async function migrateLegacyTownMaster(
  storage: StoragePort,
  claim: (name: unknown) => Promise<LegacyOutcome | null>,
) {
  const legacy = legacyTownMaster(storage);
  if (!Object.prototype.hasOwnProperty.call(legacy, "townMaster")) return;
  if (!forgetLegacyTownMaster(storage)) return;
  const name = legacy.townMaster;
  if (typeof name !== "string" || !name.trim() || name.length > 64) return;
  if ((await claim(name)) === "unmatched")
    restoreLegacyTownMaster(storage, name);
}

const claimThroughWorld = async (name: unknown) => {
  const reply = (await bridge.call("world.town_master.set", {
    legacy_name: name,
  })) as { legacy?: unknown } | null;
  const outcome = reply?.legacy;
  return outcome === "assigned" ||
    outcome === "held" ||
    outcome === "invalid" ||
    outcome === "unmatched"
    ? outcome
    : null;
};

/** Development previews only: seed the retired preference without editing browser storage. */
export function seedLegacyTownMasterPreview() {
  if (!DEVTOOLS || typeof location === "undefined") return;
  const url = new URL(location.href);
  if (!url.searchParams.has("legacyTownMaster")) return;
  const name = url.searchParams.get("legacyTownMaster") ?? "";
  url.searchParams.delete("legacyTownMaster");
  history.replaceState(history.state, "", url);
  if (!name.trim() || name.length > 64) return;
  try {
    worldLocalStorage.setItem(
      OFFICE_PREFERENCES_KEY,
      JSON.stringify({
        ...readOfficePreferences(worldLocalStorage),
        townMaster: name,
      }),
    );
  } catch {
    /* A refused fixture write leaves the real preferences unchanged. */
  }
}

/**
 * Upload a retired name once World's agents are published, and again when
 * the set of agents changes while World has not matched it yet.
 */
export function useLegacyTownMaster(world: WorldObject) {
  const agents = useMemo(
    () =>
      world.leaves
        .filter((leaf) => leaf.kind === "agent")
        .map((leaf) => leaf.id)
        .join("\n"),
    [world.leaves],
  );
  useEffect(() => {
    seedLegacyTownMasterPreview();
    if (!agents) return;
    void migrateLegacyTownMaster(worldLocalStorage, claimThroughWorld).catch(
      () =>
        store.notify({
          kind: "error",
          message:
            "Town master could not be migrated. Choose an agent in Settings → Town master.",
        }),
    );
  }, [agents]);
}
