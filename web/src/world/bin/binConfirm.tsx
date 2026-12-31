import { useSyncExternalStore } from "react";
import { ConfirmDialog } from "../../components/ModalDialogs";
import type { WorldLeafObject } from "../worldObject";
import { publishedProfiles } from "../useWorldProfiles";

/*
 * Putting an agent in the bin on purpose (owner try 6, item 16): the Town
 * master, and any agent whose chat is open in this page, go in only after
 * a confirm; any other goes in at once, its toast's Take out the undo.
 */

/** The agents whose chat window this page has open (its presentation, not World's). */
let openChats: ReadonlySet<string> = new Set();

/** The windows' record of the chats open in this page (useWorldInspectorWindows). */
export function noteOpenChats(ids: readonly string[]) {
  openChats = new Set(ids);
}

/** Whether `leaf`'s chat window is open in this page. */
export const chatOpenHere = (leaf: WorldLeafObject) => openChats.has(leaf.id);

/** Why `leaf` needs a confirm before the bin, or null when it goes in at once. */
function binConfirmReason(leaf: WorldLeafObject): string | null {
  const master = publishedProfiles().town_master;
  if (
    master &&
    master.connection_id === leaf.connectionId &&
    master.terminal_id === leaf.terminalId
  )
    return "It is the Town master.";
  if (chatOpenHere(leaf)) return "Its chat is open.";
  return null;
}

type Request = { title: string; message: string; resolve(ok: boolean): void };
let pending: Request | null = null;
const listeners = new Set<() => void>();
const publish = () => {
  for (const listener of listeners) listener();
};

/**
 * Asks once before the leaves that need it go in the bin; true when none
 * needs it or the person confirmed.
 */
export function confirmBin(leaves: readonly WorldLeafObject[]) {
  const asked = leaves.flatMap((leaf) => {
    const reason = binConfirmReason(leaf);
    return reason ? [{ leaf, reason }] : [];
  });
  if (!asked.length) return Promise.resolve(true);
  const one = asked.length === 1 ? asked[0]! : null;
  pending?.resolve(false);
  return new Promise<boolean>((resolve) => {
    pending = {
      title: one
        ? `Put ${one.leaf.label} in the bin?`
        : `Put ${asked.length} agents in the bin?`,
      message: `${one ? `${one.reason} ` : ""}${
        one ? "It closes" : "They close"
      } when the bus comes back; until then Take out puts ${
        one ? "it" : "them"
      } back.`,
      resolve,
    };
    publish();
  });
}

function settle(ok: boolean) {
  const request = pending;
  pending = null;
  publish();
  request?.resolve(ok);
}

/** Mounted once beside CoreKillConfirmHost. */
export function BinConfirmHost() {
  const request = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
  );
  // ConfirmDialog calls onConfirm then onClose: the first answer wins.
  return (
    <ConfirmDialog
      open={request !== null}
      title={request?.title ?? ""}
      message={request?.message ?? ""}
      confirmLabel="Put in bin"
      danger
      onConfirm={() => settle(true)}
      onClose={() => settle(false)}
    />
  );
}
