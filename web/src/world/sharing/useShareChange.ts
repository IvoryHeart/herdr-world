import { useState } from "react";
import type { ShareSent } from "./shareCommand";

/**
 * One change a share dialog sends: in flight, why it did not go through, and
 * what the service says happened after it did. The dialog closes by itself
 * only when there is nothing to read; `otherwise` is said when the service
 * says nothing.
 */
export function useShareChange(onClose: () => void, otherwise?: string) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const send = async (change: () => Promise<ShareSent>) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await change();
    setBusy(false);
    if ("why" in sent) return setFailure(sent.why);
    const said = sent.reply.detail ?? otherwise;
    if (said === undefined) return onClose();
    setOutcome(said);
  };
  return { busy, failure, outcome, send };
}
