/**
 * The questions the other person may see and close (openspec share-world,
 * D7, task 4.1): only those asked by an agent in the shared container, with
 * the words and who asked, as a sibling World on this computer gets them. A
 * question kept for this World's owner is never shown. An answer is recorded
 * as that person's, so the agent reads who it came from.
 *
 * A question is shown only to a grant on the container instance it was
 * asked in (its provenance key), and is closed only under the terms it was
 * listed with: the sharer's revision of the share, checked again at the
 * ledger write. The list comes in pages that fit the reply limit.
 */

import { createHash } from "node:crypto";
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import type { ShareRecord } from "../../storage/share-store";
import { SHARED_ASKS, sharedAsk } from "../../world/shared-ask";
import type { LedgerAsk } from "../../world/world-ledger";
import { type AdmittedCall, PeerRefusal } from "./handler";
import { LETTER_TEXT, PEER_LIMITS } from "./protocol";

/**
 * The key of one instance of a shared container: a question asked in it
 * carries this, so a later grant on a container made again under the same
 * name (another engine id) never sees it (openspec share-world, D7).
 */
export const containerInstanceKey = (container: {
  engine: ContainerEngineId;
  shareId: string;
  /** The engine's immutable container id. */
  id: string;
}): string =>
  createHash("sha256")
    .update(
      JSON.stringify([
        "herdr-core",
        "container-instance",
        container.engine,
        container.shareId,
        container.id,
      ]),
    )
    .digest("hex");

/** Closes one question for a person; `recheck` runs again right before the write. */
export type CloseForPerson = (
  id: string,
  close: { answer: string } | "dismiss",
  person: string,
  recheck: () => void,
) => Promise<void>;

// A newline or tab is text; any other control character could drive a terminal.
export const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;

/**
 * Where a page of the list starts: after the question with this time and id,
 * in the one order (oldest first) every page uses.
 */
const CURSOR = /^(\d{1,15}):([a-z0-9][a-z0-9_-]{0,63})$/;
const order = (left: LedgerAsk, right: LedgerAsk) =>
  left.at - right.at || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
const after = (ask: LedgerAsk, cursor: string | undefined) => {
  if (!cursor) return true;
  const [, at = "0", id = ""] = CURSOR.exec(cursor) ?? [];
  return ask.at > Number(at) || (ask.at === Number(at) && ask.id > id);
};
/** A question's text at most `length` characters, as the other World keeps it. */
const clip = (text: string, length: number) =>
  text.length <= length ? text : [...text].slice(0, length).join("");

/** One question as it crosses: no place, and no more text than a letter keeps. */
function letterOf(ask: LedgerAsk) {
  const shared = sharedAsk(ask);
  const { name, label } = shared.actor;
  return {
    ...shared,
    actor: {
      ...shared.actor,
      label: clip(label, LETTER_TEXT.name),
      ...(name ? { name: clip(name, LETTER_TEXT.name) } : {}),
    },
    question: clip(shared.question, LETTER_TEXT.question),
    options: shared.options
      .slice(0, LETTER_TEXT.options)
      .map((option) => clip(option, LETTER_TEXT.option)),
  };
}

/**
 * The list's pages are packed by their encoded size, envelope included, so a
 * page always fits the other World's reply limit; `next` names where the
 * following page starts. One letter alone is far below the budget.
 */
const PAGE_BYTES = PEER_LIMITS.replyBytes - 4 * 1024;
const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

export function sharedQuestions(ports: {
  open(): readonly LedgerAsk[];
  close: CloseForPerson;
  /**
   * The key of the container instance the share's container runs as now
   * (`containerInstanceKey`), or null when World can't say: a question is
   * shown only to a grant on the instance it was asked in.
   */
  instanceKey(share: ShareRecord): string | null;
}) {
  const visible = (share: ShareRecord) => {
    const key = ports.instanceKey(share);
    if (!key) return [];
    return ports
      .open()
      .filter((ask) => !ask.owner_only && ask.runtimes?.includes(key))
      .sort(order)
      .slice(0, SHARED_ASKS);
  };
  /** The share as stored now, under the terms the question was listed with. */
  const underTerms = (call: AdmittedCall, terms: number, key: string) => {
    const share = call.current();
    if (share.revision !== terms || ports.instanceKey(share) !== key)
      throw new PeerRefusal("terms_changed");
    return share;
  };
  const closing = async (
    call: AdmittedCall,
    id: string,
    terms: number,
    close: { answer: string } | "dismiss",
  ) => {
    const share = call.current();
    const key = ports.instanceKey(share);
    if (share.revision !== terms || !key)
      throw new PeerRefusal("terms_changed");
    if (!visible(share).some((ask) => ask.id === id))
      throw new PeerRefusal("question_closed");
    // Checked again at the ledger write: a change since admission wins.
    await ports.close(
      id,
      close,
      call.caller.endpoint,
      () => void underTerms(call, terms, key),
    );
    return {};
  };
  return {
    /**
     * One page of the questions, with the sharer's terms: the revision of
     * the share they were listed under, which a close must name.
     */
    list: async (call: AdmittedCall, params: { after?: string } = {}) => {
      const share = call.current();
      const asks: ReturnType<typeof letterOf>[] = [];
      const page = { asks, terms: share.revision };
      let used = bytes({ ok: true, result: { ...page, next: "9".repeat(80) } });
      let last: LedgerAsk | null = null;
      for (const ask of visible(share).filter((each) =>
        after(each, params.after),
      )) {
        const letter = letterOf(ask);
        const size = bytes(letter) + 1;
        if (last && used + size > PAGE_BYTES)
          return { ...page, next: `${last.at}:${last.id}` };
        asks.push(letter);
        used += size;
        last = ask;
      }
      return page;
    },
    answer: async (
      call: AdmittedCall,
      params: { id: string; terms: number; answer: string },
    ) => {
      const answer = params.answer.replaceAll("\r\n", "\n").trim();
      if (!answer || CONTROL.test(answer))
        throw new PeerRefusal("not_plain_text");
      return closing(call, params.id, params.terms, { answer });
    },
    dismiss: (call: AdmittedCall, params: { id: string; terms: number }) =>
      closing(call, params.id, params.terms, "dismiss"),
  };
}
