import { sharingOn } from "../../../../shared/sharingSetting";
import { shareHistory } from "../../share/grants/history";
import { createShareNetCommands } from "../../share/net/commands";
import {
  detectLibc,
  directNetManual,
  publishedDirectNet,
  systemDirectNetLibrary,
} from "../../share/net/library";
import type { DirectNetSlot } from "../../share/net/slot";
import { defineFeature, featureKey } from "../contract";
import { shareNetVerbs } from "./verbs";

/** The direct-connection library, its install command and its published status. */
export type ShareNet = NonNullable<DirectNetSlot["net"]>;

export const shareNetKey = featureKey<ShareNet>("share-net");
export const feature = defineFeature({
  id: shareNetKey,
  capability: "share-world",
  requires: [],
  verbs: shareNetVerbs,
  create(kernel) {
    const root = kernel.paths.root;
    const explicit = process.env.HERDR_WORLD_IROH_LIB || undefined;
    const library = systemDirectNetLibrary(root, process.env, () =>
      kernel.sharing?.publish(),
    );
    const here = directNetManual(
      process.platform,
      process.arch,
      detectLibc(process.platform),
      root,
    );
    // Someone who names the file themselves sees that path.
    const manual = here && explicit ? { ...here, path: explicit } : here;
    const log = (message: string) => kernel.logger.warn(message);
    const commands = createShareNetCommands({
      library,
      enabled: async () => sharingOn((await kernel.settings.read()).ui),
      history: shareHistory({
        ledger: () => kernel.storage.ledger(),
        now: () => kernel.clock.now(),
        log,
      }),
      scheduler: kernel.scheduler,
      log,
    });
    const net: ShareNet = {
      library,
      commands,
      published: () => publishedDirectNet(library.status(), manual),
    };
    if (kernel.sharing) kernel.sharing.slot.net = net;
    return {
      api: net,
      rpc: {},
      stop: { quiesce: () => commands.stop() },
    };
  },
});
