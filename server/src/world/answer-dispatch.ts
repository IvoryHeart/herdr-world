import { agentInputFailure } from "../adapters/agent-input";
import { deliverCore } from "../herdr-core/delivery";
import { CoreFenceError } from "../herdr-core/fence";
import { CoreRpcError } from "../herdr-core/client";
import {
  ANSWER_DELIVERY_VERB,
  herdrRecipient,
  isQuestionAsker,
  sameRecipient,
  type AnswerRecipient,
} from "./ask-delivery-types";
import type { LedgerAsk, LedgerStore } from "./world-ledger";
import type { createAskRecipients, RecipientResolution } from "./ask-recipient";
import {
  attentionRetryDelay,
  type StoragePorts,
} from "../storage/world-protocol";
import type { EffectEntry, EffectStore } from "../effects/types";
import { createEffectRunner, type EffectDriver } from "../effects/runner";

export function answerPrompt(ask: LedgerAsk) {
  const text = `Answer to ${ask.id}:\nQuestion: ${ask.question}\nAnswer from ${ask.answer?.by ?? "owner"}: ${ask.answer?.text ?? ""}`;
  const pointer = text.length > 12_000;
  return {
    pointer,
    text: pointer
      ? `Answer to ${ask.id} is stored in World. Run herdr-world ask get ${ask.id} to read it.`
      : text,
  };
}

/** Chat retains its late input boundary; the shared runner owns durable attempts. */
export function createAnswerDispatcher(deps: {
  ledger(): LedgerStore;
  effects(): EffectStore;
  incarnation: string;
  recipients: ReturnType<typeof createAskRecipients>;
  clock: StoragePorts["clock"];
  scheduler: StoragePorts["scheduler"];
  changed(): void;
  log(message: string): void;
  /** Another reference-only record delivery using the same native input boundary. */
  delivery?: {
    verb: string;
    recipient(entry: EffectEntry): AnswerRecipient | null;
    pending(entry: EffectEntry): boolean;
    prompt(entry: EffectEntry): { text: string; pointer: boolean };
    resolve(entry: EffectEntry): Promise<RecipientResolution>;
    guard(entry: EffectEntry): boolean;
  };
}) {
  const bindings = new Map<string, RecipientResolution>();
  const sameAnswer = (entry: EffectEntry) => {
    const ask = deps.ledger().ask(entry.record_id);
    return ask &&
      ask.answer?.occurrence === entry.intent?.params.answer_occurrence &&
      !ask.withdrawn &&
      sameRecipient(ask.recipient, entry.intent?.condition.recipient)
      ? ask
      : null;
  };
  const recipientOf = (entry: EffectEntry) =>
    deps.delivery
      ? deps.delivery.recipient(entry)
      : entry.intent?.condition.recipient;
  const pending = (entry: EffectEntry) =>
    deps.delivery ? deps.delivery.pending(entry) : !!sameAnswer(entry);
  const promptOf = (entry: EffectEntry) =>
    deps.delivery
      ? deps.delivery.prompt(entry)
      : answerPrompt(sameAnswer(entry)!);
  const actorAllowed = (entry: EffectEntry) => {
    if (deps.delivery) return pending(entry) && deps.delivery.guard(entry);
    const ask = sameAnswer(entry),
      actor = entry.intent?.actor;
    return Boolean(
      ask &&
        actor &&
        (actor.kind === "owner" ||
          (!ask.owner_only &&
            actor.actor.verified &&
            !isQuestionAsker(ask, actor.actor))),
    );
  };
  const driver: EffectDriver = {
    async authorize(entry) {
      if (deps.delivery) return pending(entry) ? "allowed" : "refused";
      const ask = sameAnswer(entry);
      if (!ask || !entry.intent) return "refused";
      const result = await deps.recipients.authorize(entry.intent.actor, ask);
      return result === "pending" ? "wait" : result;
    },
    preconditions: (entry) => (pending(entry) ? "allowed" : "refused"),
    async resolve(entry) {
      const binding = deps.delivery
        ? await deps.delivery.resolve(entry)
        : await deps.recipients.resolve(recipientOf(entry));
      bindings.set(entry.id, binding);
      if (binding.state !== "attached") return binding;
      const fence = deps.recipients.fence(recipientOf(entry));
      if (
        !fence ||
        fence.generation !== binding.lease.generation ||
        !entry.target
      )
        return {
          state: "unresolved",
          reason: "The original runtime retired during preparation",
        };
      return { state: "attached", targets: [{ capture: entry.target, fence }] };
    },
    guard(entry, targets) {
      const binding = bindings.get(entry.id);
      return Boolean(
        actorAllowed(entry) &&
          binding?.state === "attached" &&
          binding.lease.isCurrent() &&
          targets[0]?.fence.generation === binding.lease.generation,
      );
    },
    async invoke(entry, context) {
      const resolution = await driver.resolve(entry);
      if (resolution.state !== "attached")
        return {
          state: resolution.state === "unresolved" ? "wait" : "refused",
          reason: resolution.reason,
        };
      const binding = bindings.get(entry.id)!;
      const eligible = pending(entry),
        recipient = recipientOf(entry);
      if (
        binding.state === "attached" &&
        binding.kind === "core" &&
        eligible &&
        recipient?.adapter === "herdr-core"
      ) {
        const prompt = promptOf(entry);
        let marked = false;
        try {
          await binding.lease.send(
            prompt.text,
            async () => {
              if (!actorAllowed(entry) || !binding.lease.isCurrent())
                return false;
              marked = await context.beforeSubmit();
              return marked && context.guard() && binding.lease.isCurrent();
            },
            () => actorAllowed(entry) && context.guard(),
            !!deps.delivery,
          );
          return {
            state: "delivered",
            receipt: { source: "herdr-core", pointer: prompt.pointer },
          };
        } catch (error) {
          if (
            deps.delivery &&
            error instanceof CoreRpcError &&
            ["blocked", "status_mismatch"].includes(error.kind ?? "")
          )
            return {
              state: "wait",
              reason: "Receiver is busy; wake waits for idle",
              not_submitted: true,
            };
          const admission = agentInputFailure(error);
          if (admission)
            return {
              state: admission.reason === "unavailable" ? "wait" : "refused",
              reason: admission.message,
              not_submitted: true,
            };
          const refused =
            error instanceof CoreRpcError ||
            (error instanceof CoreFenceError && error.stage !== "publication");
          return {
            state: refused || !marked ? "refused" : "uncertain",
            reason: refused
              ? "Original agent is not attached or core refused the answer; not delivered, use ask get"
              : "The core send outcome is uncertain; never retried automatically, use ask get",
            ...(refused ? { not_submitted: true } : {}),
          };
        } finally {
          bindings.delete(entry.id);
        }
      }
      // Only a Herdr (TUI) Chat session takes answers from World today.
      if (
        binding.state !== "attached" ||
        binding.kind === "core" ||
        !eligible ||
        !recipient ||
        !herdrRecipient(recipient)
      )
        return {
          state: "refused",
          reason: "Original answer binding is unavailable",
        };
      const prompt = promptOf(entry);
      if (binding.core) {
        try {
          const result = await deliverCore(
            binding.lease,
            recipient.pane_id,
            binding.token,
            { kind: "message", text: prompt.text },
            {
              onlyIfIdle: !!deps.delivery,
              beforeSubmit: () => context.beforeSubmit(),
              guard: () => actorAllowed(entry) && context.guard(),
            },
          );
          if (result.status === "sent")
            return {
              state: "delivered",
              receipt: {
                source: "herdr-core",
                turn: result.turn,
                fingerprint: recipient.conversation.fingerprint,
                pointer: prompt.pointer,
              },
            };
          if (result.status === "uncertain")
            return { state: "uncertain", reason: result.message };
          return {
            state: "refused",
            reason: result.message,
            not_submitted: true,
          };
        } finally {
          bindings.delete(entry.id);
        }
      }
      let marked = false,
        confirmed = false;
      try {
        const result =
          await binding.lease.runtime.agentSessions!.conversation.send({
            pane_id: recipient.pane_id,
            text: prompt.text,
            session_fingerprint: binding.conversation.session_fingerprint!,
            baseline: binding.conversation.messages
              .filter((message) => message.role === "user")
              .map((message) => message.id),
            beforeSubmit: async () => {
              marked = await context.beforeSubmit();
              return marked && binding.lease.isCurrent();
            },
            guard: (info) =>
              actorAllowed(entry) &&
              (!marked || context.guard()) &&
              deps.recipients.guard(recipient, binding.lease, info),
            submitted: (fingerprint) => {
              confirmed =
                fingerprint === binding.conversation.session_fingerprint!;
            },
          });
        if (result.status === "sent")
          return marked && confirmed
            ? {
                state: "delivered",
                receipt: {
                  source: "herdr-chat",
                  delivery_id: result.delivery.id,
                  fingerprint: binding.conversation.session_fingerprint!,
                  pointer: prompt.pointer,
                },
              }
            : {
                state: "uncertain",
                reason:
                  "Pane submission could not be confirmed for the original session; use ask get",
              };
        const retry =
          !binding.lease.isCurrent() ||
          ["blocked", "unsettled", "unavailable"].includes(result.reason);
        return {
          state: retry ? "wait" : "refused",
          reason: retry
            ? "Chat submitted nothing; waiting for admission on the original binding"
            : `Original agent is not attached or Chat refused input; not delivered, use ask get. ${result.message}`,
          not_submitted: true,
        };
      } finally {
        bindings.delete(entry.id);
      }
    },
  };
  return createEffectRunner({
    ...deps,
    store: deps.effects(),
    verb: deps.delivery?.verb ?? ANSWER_DELIVERY_VERB.name,
    retryDelay: (attempt) => Math.min(60_000, attentionRetryDelay(attempt)),
    driver: (verb) =>
      verb === (deps.delivery?.verb ?? ANSWER_DELIVERY_VERB.name)
        ? driver
        : undefined,
    log: (error) => deps.log(`Answer delivery failed: ${String(error)}`),
  });
}
