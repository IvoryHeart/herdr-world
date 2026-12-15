/**
 * Installing the direct-connection library through World (openspec
 * share-world, D18): `world.command` on the `share_net` entity, field
 * `install`, from Settings or `herdr-world share-net install`. It is
 * refused, unrecorded, while sharing is off and on a computer with no build;
 * otherwise it is one history entry, recorded before the download starts and
 * settled in place with how it ended. The command answers once the install
 * has started; the published status (`share_net`) shows it installing, then
 * ready or failed, in every view.
 */

import { fields } from "../../../../shared/shareFields";
import { DIRECT_NET_VERSION } from "../../../../shared/shareNet";
import type { Scheduler } from "../../service/clock";
import type { ShareHistory } from "../grants/history";
import type { DirectNetLibrary } from "./library";

export type ShareNetCommand = {
  id: string;
  entity: { kind: "share_net" };
  field: "install";
  value: "";
};

export type ShareNetResult = {
  id: string;
  state: "stored" | "refused" | "failed";
  detail?: string;
};

/** How long one install may take, download and check included. @internal */
export const INSTALL_DEADLINE_MS = 5 * 60_000;

const INVALID = "That direct-connection command is not valid.";
const OFF = "Turn on sharing first: direct connections are part of sharing.";
const NOT_RECORDED = "World could not record the change, so it made none.";

/** A `world.command` for the library, or null when it is another one. */
export function parseShareNetCommand(params: unknown): ShareNetCommand | null {
  const input = fields(params);
  if (fields(input?.entity)?.kind !== "share_net") return null;
  const id = input?.id;
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 64 ||
    input?.field !== "install" ||
    (input.value !== undefined && input.value !== "")
  )
    throw new Error(INVALID);
  return { id, entity: { kind: "share_net" }, field: "install", value: "" };
}

export function createShareNetCommands(ports: {
  library: DirectNetLibrary;
  /** Whether sharing is on (D16). */
  enabled(): Promise<boolean>;
  history: ShareHistory;
  scheduler: Scheduler;
  log(message: string): void;
}) {
  /** Ends the install in progress when World stops. */
  const running = new Set<AbortController>();
  /** Installs whose history entry isn't settled yet. */
  const settling = new Set<Promise<void>>();
  const label = `direct connections (iroh ${DIRECT_NET_VERSION})`;

  async function submit(
    command: ShareNetCommand,
    by = "World",
  ): Promise<ShareNetResult> {
    const { id } = command;
    if (!(await ports.enabled())) return { id, state: "refused", detail: OFF };
    const now = ports.library.status();
    if (now.state === "unsupported" || now.state === "ready")
      return now.state === "ready"
        ? { id, state: "stored", detail: now.detail }
        : { id, state: "refused", detail: now.detail };
    if (now.state === "installing")
      return { id, state: "stored", detail: now.detail };
    let settle: (summary: string) => Promise<void>;
    try {
      settle = await ports.history.begin({
        by,
        command: "share.net.install",
        summary: `Installing ${label}`,
      });
    } catch (error) {
      ports.log(`Direct connections history not recorded: ${String(error)}`);
      return { id, state: "failed", detail: NOT_RECORDED };
    }
    const stop = new AbortController();
    running.add(stop);
    const deadline = ports.scheduler.schedule(
      () => stop.abort(),
      INSTALL_DEADLINE_MS,
    );
    const done = ports.library.install(stop.signal);
    const settled = done.then(async (result) => {
      deadline.cancel();
      running.delete(stop);
      await settle(
        result.ok
          ? `Installed ${label}`
          : `Installing ${label} failed: ${result.why}`,
      );
    });
    settling.add(settled);
    void settled.then(() => settling.delete(settled));
    return { id, state: "stored", detail: ports.library.status().detail };
  }

  return {
    submit,
    stop() {
      for (const each of running) each.abort();
    },
    /** Resolves once every install started so far has settled its history. */
    settled: () => Promise.all([...settling]).then(() => undefined),
  };
}

export type ShareNetCommands = ReturnType<typeof createShareNetCommands>;
