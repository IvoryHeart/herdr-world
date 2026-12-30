/**
 * Answering a blocked agent's own question, with Chat's checked answer: the
 * service sends it only while the agent still shows the question that was
 * read (its fingerprint). Needs you and the selection's card share it, so an
 * answer goes the same way from either.
 */

import { useEffect, useState } from "react";
import { chooseTrust } from "../components/chat/blocks/trust";
import type {
  AnswerResult,
  PendingPrompt,
  TrustChoice,
} from "../components/chat/types";
import { chatClient } from "../coreRecipient";
import { leafOwner } from "./conversationRead";
import type { WorldLeafObject } from "./worldObject";

export type AgentAnswered = Pick<
  Extract<AnswerResult, { status: "sent" }>,
  "number" | "label" | "text" | "acknowledged" | "unconfirmed_reason"
> & { question: string[]; fingerprint: string };

export function useAgentAnswer(
  leaf: WorldLeafObject | null,
  prompt: PendingPrompt | null,
  /** Reads the conversation again after a folder-trust choice. */
  reread: () => void,
) {
  const [answering, setAnswering] = useState(false);
  const [notice, setNotice] = useState("");
  const [answered, setAnswered] = useState<AgentAnswered | null>(null);
  // A different question replaces the last answer's receipt, as in Chat, so
  // returning to an earlier question shows its answers again.
  useEffect(() => {
    if (prompt && prompt.fingerprint !== answered?.fingerprint)
      setAnswered(null);
    // Only a new question resets the receipt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt?.fingerprint]);
  // A herdr-core agent's answer names the program the person saw.
  const owner = () => {
    const client = leaf ? leafOwner(leaf) : null;
    return client && leaf ? chatClient(client, leaf.pane) : null;
  };
  /** Sends one answer; true once the service sent it. */
  const answer = async (key: string, text?: string): Promise<boolean> => {
    const client = owner();
    if (!leaf || !prompt || !client || answering) return false;
    setAnswering(true);
    setNotice("");
    try {
      const result = (await client.call("agent_conversation.answer", {
        pane_id: leaf.pane.pane_id,
        key,
        ...(text !== undefined ? { text } : {}),
        prompt_fingerprint: prompt.fingerprint,
      })) as AnswerResult;
      if (result.status !== "sent") {
        setNotice(result.message);
        return false;
      }
      setAnswered({
        fingerprint: prompt.fingerprint,
        question: prompt.question,
        number: result.number,
        label: result.label,
        ...(result.text !== undefined ? { text: result.text } : {}),
        acknowledged: result.acknowledged,
        unconfirmed_reason: result.unconfirmed_reason,
      });
      return true;
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      setAnswering(false);
    }
  };
  // A harness's folder-trust question, as in Chat.
  const trust = async (choice: TrustChoice) => {
    const client = owner();
    if (!leaf || !prompt?.trust || !client || answering) return;
    setAnswering(true);
    setNotice("");
    setNotice(await chooseTrust(client, leaf.pane.pane_id, prompt, choice));
    setAnswering(false);
    reread();
  };
  return { answering, notice, answered, answer, trust };
}
