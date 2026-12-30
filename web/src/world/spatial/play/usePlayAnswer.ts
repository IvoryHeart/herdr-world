/**
 * Answering from the selection's card: the question the selected agent
 * waits on, its choices by number, and the one marked. Nothing is marked
 * until a digit or a press marks it, and a mark belongs to the question it
 * was made on, so Enter never answers a question nobody read. Answers go
 * the way Needs you sends them (agentAnswer.ts, worldAsks.ts).
 */

import { useState } from "react";
import type { PendingPrompt } from "../../../components/chat/types";
import { useAgentAnswer } from "../../agentAnswer";
import { sharedAsksStore, type WorldAsk } from "../../worldAsks";
import type { WorldLeafObject } from "../../worldObject";

type PlayChoice = {
  /** The digit that marks it. */
  number: number;
  label: string;
  description?: string;
  /** It is sent with words of your own. */
  text?: boolean;
};

export type PlayQuestion = {
  /** Which question this is: another one takes no mark over. */
  id: string;
  text: string;
  choices: readonly PlayChoice[];
  /** It is answered in words alone. */
  words: boolean;
  /** Why it can't be answered on the card. */
  elsewhere: string | null;
};

/** @internal The question an ask or a blocked agent's prompt puts. */
export function playQuestion(
  ask: WorldAsk | null,
  prompt: PendingPrompt | null,
): PlayQuestion | null {
  if (ask)
    return {
      id: `ask:${ask.id}`,
      text: ask.question,
      choices: ask.alert_only
        ? []
        : [
            ...ask.options.map((label, index) => ({
              number: index + 1,
              label,
            })),
            ...(ask.options.length
              ? [
                  {
                    number: ask.options.length + 1,
                    label: "Other…",
                    text: true,
                  },
                ]
              : []),
          ].filter(({ number }) => number <= 9),
      words: !ask.alert_only && ask.options.length === 0,
      elsewhere: ask.alert_only
        ? `This was asked in ${ask.home?.name ?? "another World"}: answer it there`
        : null,
    };
  if (!prompt) return null;
  const choices = prompt.trust
    ? []
    : prompt.options
        .filter(({ number, key }) => key && /^[1-9]$/.test(number))
        .map((option) => ({
          number: Number(option.number),
          label: option.label,
          ...(option.description ? { description: option.description } : {}),
          ...(option.input ? { text: true } : {}),
        }));
  return {
    id: `prompt:${prompt.fingerprint}`,
    text: prompt.question.join("\n"),
    choices,
    words: false,
    elsewhere: choices.length
      ? null
      : (prompt.unanswerable ?? "This one is answered in its chat"),
  };
}

/** What a send would carry: a marked choice, with its words when it needs them. */
type Mark = { question: string; number: number | null; text: string };

export function usePlayAnswer({
  leaf,
  ask,
  prompt,
  reread,
}: {
  leaf: WorldLeafObject | null;
  ask: WorldAsk | null;
  prompt: PendingPrompt | null;
  reread(): void;
}) {
  const agent = useAgentAnswer(leaf, prompt, reread);
  const [held, setHeld] = useState<Mark | null>(null);
  /**
   * Each ask's send: under way, or why it was refused. Kept by question, so
   * a late reply is never shown on another, nor holds it up.
   */
  const [sends, setSends] = useState<
    Readonly<Record<string, { sending: boolean; error: string }>>
  >({});
  const putSend = (id: string, sending: boolean, error = "") =>
    setSends((all) => ({ ...all, [id]: { sending, error } }));
  // An answered prompt stays on screen for a moment: it asks nothing now.
  const open =
    !ask && prompt && prompt.fingerprint === agent.answered?.fingerprint
      ? null
      : prompt;
  const question = playQuestion(ask, open);
  const mark = question && held?.question === question.id ? held : null;
  const chosen = question?.choices.find(
    ({ number }) => number === mark?.number,
  );
  const text = mark?.text.trim() ?? "";
  const own = question ? sends[question.id] : undefined;
  const sending = ask ? Boolean(own?.sending) : agent.answering;
  const ready = Boolean(
    question && (question.words || chosen?.text ? text : chosen),
  );
  return {
    question,
    marked: chosen?.number ?? null,
    text: mark?.text ?? "",
    /** The marked choice, or the question itself, takes words. */
    wantsText: Boolean(question?.words || chosen?.text),
    ready,
    sending,
    notice: ask ? (own?.error ?? "") : agent.notice,
    mark(number: number) {
      if (!question?.choices.some((choice) => choice.number === number)) return;
      if (own?.error) putSend(question.id, own.sending);
      setHeld({ question: question.id, number, text: mark?.text ?? "" });
    },
    type(value: string) {
      if (question)
        setHeld({
          question: question.id,
          number: chosen?.number ?? null,
          text: value,
        });
    },
    /** Sends what is marked; null when nothing went, else what was sent. */
    async send(): Promise<string | null> {
      if (!question || !ready || sending) return null;
      const label = question.words || chosen?.text ? text : chosen!.label;
      if (ask) {
        putSend(question.id, true);
        const problem = await sharedAsksStore().answer(ask.id, label);
        putSend(question.id, false, problem ?? "");
        return problem ? null : label;
      }
      const option = prompt?.options.find(
        ({ number }) => number === String(chosen?.number),
      );
      if (!option) return null;
      return (await agent.answer(option.key, option.input ? text : undefined))
        ? label
        : null;
    },
    /** Drops the mark; a refusal stays with its own question. */
    unmark: () => setHeld(null),
    /** Drops the mark and puts away why the last send was refused. */
    clear() {
      setHeld(null);
      if (question && own?.error) putSend(question.id, own.sending);
      agent.dismiss();
    },
  };
}
