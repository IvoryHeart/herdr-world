import type { PublishedDirectNet } from "../../../../shared/shareNet";
import type { ShareNetCommands } from "./commands";
import type { DirectNetLibrary } from "./library";

/**
 * Where World's publication and `world.command` find the direct-connection
 * library, once the share-net feature has filled it (share-world D18).
 */
export type DirectNetSlot = {
  net: {
    library: DirectNetLibrary;
    commands: ShareNetCommands;
    /** The status as `world.snapshot` publishes it (`share_net`). */
    published(): PublishedDirectNet;
  } | null;
};
