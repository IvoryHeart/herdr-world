import { DEFAULT_CHIMES } from "../../../../shared/chimes";
import { bridge } from "../../api";
import {
  refreshProfiles,
  type ProfilesDocument,
  type TerminalKey,
} from "../agentProfiles";
import { publishProfilesForFixture } from "../useWorldProfiles";

/**
 * Browser fixtures exercise the synced profiles store without a World
 * service; the Town master views show is what World would publish.
 * `legacy` names the terminal World would match for a browser's retired
 * Town master name (server/src/rpc/world.ts `claimLegacyTownMaster`).
 */
export function installTownMasterFixture(
  options: { legacy?: (name: string) => TerminalKey | null } = {},
) {
  let document: ProfilesDocument = {
    version: 1,
    revision: 1,
    profiles: [],
    assignments: [],
    chimes: structuredClone(DEFAULT_CHIMES),
    town_master: null,
  };
  const publish = () =>
    publishProfilesForFixture({
      town_master: document.town_master
        ? {
            connection_id: document.town_master.connection_id,
            terminal_id: document.town_master.terminal_id,
          }
        : null,
      agents: [],
    });
  publish();
  const call = bridge.call.bind(bridge);
  bridge.call = async (method, params, timeout) => {
    if (method === "world.profiles.get") return structuredClone(document);
    const legacyName = (params as { legacy_name?: unknown } | undefined)
      ?.legacy_name;
    if (method === "world.town_master.set" && legacyName !== undefined) {
      // World never replaces a holder and matches the name itself.
      if (document.town_master) return { legacy: "held" };
      const holder =
        typeof legacyName === "string" ? options.legacy?.(legacyName) : null;
      if (!holder) return { legacy: "unmatched" };
      document = {
        ...document,
        revision: document.revision + 1,
        town_master: holder,
      };
      publish();
      return { legacy: "assigned" };
    }
    if (method === "world.town_master.set") {
      document = {
        ...document,
        revision: document.revision + 1,
        town_master: params?.terminal as TerminalKey | null,
      };
      publish();
      return structuredClone(document);
    }
    return call(method, params, timeout);
  };
  return async (holder: TerminalKey | null) => {
    document = {
      ...document,
      revision: document.revision + 1,
      town_master: holder,
    };
    publish();
    await refreshProfiles();
  };
}
