/**
 * The questions the other person may see and close (openspec share-world,
 * D7, task 4.1): only those asked by an agent in the shared container, with
 * the words and who asked, as a sibling World on this computer gets them. A
 * question kept for this World's owner is never shown. An answer is recorded
 * as that person's, so the agent reads who it came from.
 */
import type { ShareRecord } from "../../storage/share-store";
import { SHARED_ASKS, sharedAsk } from "../../world/shared-ask";
import type { LedgerAsk } from "../../world/world-ledger";
import { type AdmittedCall, PeerRefusal } from "./handler";

/** Closes one question for a person; `recheck` runs again right before the write. */
export type CloseForPerson = (
  id: string,
  close: { answer: string } | "dismiss",
  person: string,
  recheck: () => void,
) => Promise<void>;

// A newline or tab is text; any other control character could drive a terminal.
// oxlint-disable-next-line no-control-regex -- these are what is refused
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;

export function sharedQuestions(ports: {
  open(): readonly LedgerAsk[];
  close: CloseForPerson;
  /** The runtime key a question asked in that container carries. */
  containerKey(container: Pick<ShareRecord, "engine" | "shareId">): string;
}) {
  const visible = (share: ShareRecord) => {
    const key = ports.containerKey(share);
    return ports
      .open()
      .filter((ask) => !ask.owner_only && ask.runtimes?.includes(key));
  };
  const closing = async (
    call: AdmittedCall,
    id: string,
    close: { answer: string } | "dismiss",
  ) => {
    if (!visible(call.current()).some((ask) => ask.id === id))
      throw new PeerRefusal("This question is already closed or not shared.");
    await ports.close(id, close, call.person.login, () => void call.current());
    return {};
  };
  return {
    list: async (call: AdmittedCall) => ({
      asks: visible(call.current()).slice(0, SHARED_ASKS).map(sharedAsk),
    }),
    answer: async (
      call: AdmittedCall,
      params: { id: string; answer: string },
    ) => {
      const answer = params.answer.replaceAll("\r\n", "\n").trim();
      if (!answer || CONTROL.test(answer))
        throw new PeerRefusal("An answer needs plain text.");
      return closing(call, params.id, { answer });
    },
    dismiss: (call: AdmittedCall, params: { id: string }) =>
      closing(call, params.id, "dismiss"),
  };
}
