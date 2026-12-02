import {
  AppDocument,
  appIntentIds,
  appSpaceId,
  captionAppPlacement,
  editAppDocument,
  serializeCoreLayout,
  type CoreLayoutLease,
} from "./app-layout-edit";
import { CoreOperationFence } from "./fence";
import { CORE_FLOAT_LABEL } from "./topology";

/** Removed terminals checked against core per run; the rest wait for the next. */
const GONE_CHECKS = 128;

/**
 * Keeps Herdr's shared layout current after core reported a terminal added
 * or removed on this connection. It never runs on connect or on a read
 * alone (connections.ts decides that), and it writes only:
 *
 * - removals: a pane whose terminal core answers `not_found` for (core never
 *   reuses an address) leaves the document, whoever created it, and so does
 *   a tab that held nothing else. Spaces stay.
 * - adoptions: each named terminal, added since this connection's baseline,
 *   whose `herdr.space` label names where it belongs while the document has
 *   no pane for it. Only that terminal is placed and captioned.
 *
 * Returns the terminals this run placed.
 */
export function maintainCoreAppLayout(
  lease: CoreLayoutLease,
  added: readonly string[],
): Promise<string[]> {
  return serializeCoreLayout(lease, async () => {
    if (!lease.runtime.offers("doc.set")) return [];
    const fence = CoreOperationFence.admit(lease);
    const mirror = lease.runtime.core.mirror;
    const read = await lease.runtime.documentRead(fence);
    const initial = new AppDocument(read.value, read.version);
    // A pane in this read names a terminal core created before it. If core
    // now answers not_found, it was removed and its address never returns.
    const unknown = initial.layout.spaces
      .flatMap((s) => s.tabs.flatMap((t) => t.terminals))
      .filter((address) => !mirror.terminal(address))
      .slice(0, GONE_CHECKS);
    const gone: string[] = [];
    for (const address of unknown)
      if (await lease.runtime.terminalGone(fence, address)) gone.push(address);
    const plans = added.flatMap((address) => {
      const t = mirror.terminal(address);
      const space = t?.labels?.["herdr.space"];
      if (
        !t ||
        t.remote ||
        t.state !== "live" ||
        !space ||
        t.labels?.[CORE_FLOAT_LABEL] ||
        placed(initial, address)
      )
        return [];
      const crew = space === "crew";
      return [
        {
          address,
          space,
          tab: t.labels?.["herdr.tab"] || appSpaceId(),
          // Herdr names an unnamed space from its folder. Only the
          // authorized crew bootstrap gets a written name.
          spaceName: crew ? "Crew" : "",
          name: crew && typeof t.name === "string" ? t.name : "",
          folder: typeof t.cwd === "string" ? t.cwd : "",
          ids: appIntentIds(),
        },
      ];
    });
    if (!gone.length && !plans.length) return [];
    let adopted: string[] = [];
    const layout = await editAppDocument(
      lease,
      () => (document) => {
        adopted = [];
        for (const address of gone) document.removeTerminal(address);
        for (const p of plans) {
          if (placed(document, p.address)) continue;
          const tab = document.tab(p.tab);
          // Another editor's tab of that ID lives elsewhere: never move it.
          if (tab && tab.space.id !== p.space) continue;
          if (!document.space(p.space) && document.hasId(p.space)) continue;
          if (!tab && document.hasId(p.tab)) continue;
          document.adopt(
            p.space,
            p.tab,
            p.address,
            p.ids,
            p.name,
            p.spaceName,
            p.folder,
          );
          adopted.push(p.address);
        }
      },
      plans.map((p) => p.address),
      // A plan skipped for an ID clash is not adopted, so never kept.
      () => adopted,
    );
    lease.runtime.layoutChanged();
    await captionAppPlacement(lease, adopted, layout, () =>
      fence.check("dispatch"),
    );
    return adopted;
  });
}

/**
 * Removes terminals that a World move just ended, so the desk an agent
 * left goes too (#1620). Core keeps an ended terminal's record (`finished`),
 * so upkeep, which waits for core's `not_found`, would leave its tab as an
 * empty desk. Callers pass only terminals World killed with a confirmed
 * kill, or that core no longer shows live. A terminal still live in the
 * mirror is kept. `removeTerminal` drops the containers it emptied and a
 * tab only when it held nothing else, so a desk that holds another pane
 * stays. Spaces stay.
 *
 * Returns true when the document changed.
 */
export function forgetEndedCoreTerminals(
  lease: CoreLayoutLease,
  addresses: readonly string[],
  killed: readonly string[] = [],
): Promise<boolean> {
  return serializeCoreLayout(lease, async () => {
    if (!lease.runtime.offers("doc.set")) return false;
    const mirror = lease.runtime.core.mirror;
    const ended = addresses.filter(
      (address) =>
        !address.includes("/") &&
        (killed.includes(address) ||
          mirror.terminal(address)?.state !== "live"),
    );
    const shown = lease.runtime.appLayout.layout;
    if (!ended.length || (shown && !ended.some((a) => placedIn(shown, a))))
      return false;
    let changed = false;
    await editAppDocument(lease, () => (document) => {
      changed = false;
      for (const address of ended)
        if (document.removeTerminal(address)) changed = true;
    });
    if (changed) lease.runtime.layoutChanged();
    return changed;
  });
}

function placedIn(layout: AppDocument["layout"], address: string) {
  return layout.spaces.some((s) =>
    s.tabs.some((t) => t.terminals.includes(address)),
  );
}

function placed(document: AppDocument, address: string) {
  return placedIn(document.layout, address);
}
