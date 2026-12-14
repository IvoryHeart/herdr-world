import { questionAskerKey } from "../../../shared/questionAsker";
import { askQuestionHint } from "../../../shared/askCommands";
import { isQuestionAsker } from "./ask-delivery-types";
import { CliError } from "./world-cli-errors";
import type { CliHost, WorldCliDeps } from "./world-cli";
import { paneActor } from "./world-cli-actor";
export { askSessionFingerprint } from "./world-cli-actor";
import {
  askClosed,
  LEDGER_LIMITS,
  type CliActor,
  type LedgerStore,
} from "./world-ledger";

export const ASK_WAIT_MAX_MS = 20_000;
const usage = (message: string): never => {
  throw new CliError("usage", message);
};
const refused = (message: string): never => {
  throw new CliError("refused", message);
};
const notFound = (message: string): never => {
  throw new CliError("not_found", message);
};
const text = (
  value: unknown,
  what: string,
  max = LEDGER_LIMITS.text,
): string => {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    usage(`${what} must be text of at most ${max} characters`);
  return (value as string).trim();
};

/** Creation idempotency stays scoped to the verified asking occupant. */
function sameAsker(left: CliActor, right: CliActor) {
  return (
    left.verified &&
    right.verified &&
    left.connection_id === right.connection_id &&
    (left.connection_generation === right.connection_generation ||
      Boolean(
        left.agent_session_fingerprint && right.agent_session_fingerprint,
      )) &&
    left.pane_id === right.pane_id &&
    left.terminal_id === right.terminal_id &&
    left.agent_session_fingerprint === right.agent_session_fingerprint &&
    left.agent_session_id === right.agent_session_id
  );
}

/** Closure changes only World storage; it never grants a runtime send lease. */
function canWithdraw(left: CliActor, right: CliActor) {
  const key = questionAskerKey(left);
  // Legacy records without a stable terminal retain their stricter guard.
  return key !== null
    ? key === questionAskerKey(right)
    : sameAsker(left, right);
}

function questionCap(message: string): never {
  throw new CliError(
    "question_cap",
    `${message}; wait until a question closes before asking again`,
  );
}

/**
 * The asker as World shows it: a verified caller as identified, and an
 * unverified caller's claimed pane where exactly one local Herdr has it,
 * still marked unverified. Either way, Herdr's name for the agent there.
 */
async function placeAsker(
  hosts: readonly CliHost[],
  actor: CliActor,
): Promise<CliActor> {
  const paneId = actor.pane_id;
  if (!paneId) return actor;
  let host = hosts.find(
    (entry) =>
      entry.connection_id === actor.connection_id &&
      entry.generation === actor.connection_generation,
  );
  let placed = actor;
  if (!actor.verified) {
    const found: { host: CliHost; actor: CliActor }[] = [];
    for (const entry of hosts) {
      if (!entry.local) continue;
      const pane = await paneActor(entry, paneId);
      if (pane.state === "unknown") return actor;
      if (pane.state === "present")
        found.push({ host: entry, actor: pane.actor });
    }
    if (found.length !== 1) return actor;
    host = found[0]!.host;
    placed = { ...found[0]!.actor, label: actor.label, verified: false };
  }
  if (!host || !placed.agent) return placed;
  const agent = (
    (await host.call("agent.get", { target: paneId }).catch(() => null)) as {
      agent?: { name?: unknown };
    } | null
  )?.agent;
  return typeof agent?.name === "string" && agent.name.trim()
    ? { ...placed, name: agent.name.trim().slice(0, 100) }
    : placed;
}

/** Wait `ms`, or less when `signal` aborts. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/** Runtime fingerprints a new question belongs to, kept with it (#1152). */
export type AskRuntimeDeps = { askRuntimes?(asker: CliActor): string[] };

export async function handleWorldAsk(
  deps: WorldCliDeps,
  command: string,
  params: Record<string, unknown>,
  actor: CliActor,
  now: () => number,
): Promise<unknown> {
  switch (command) {
    case "ask ls": {
      if (!actor.verified)
        refused("listing your questions requires a verified asking terminal");
      const at = now();
      return deps.ledger
        .get()
        .asks.filter((ask) => canWithdraw(ask.actor, actor))
        .reverse()
        .sort((left, right) => right.at - left.at)
        .map((ask) => ({
          id: ask.id,
          state: ask.withdrawn
            ? "withdrawn"
            : ask.answer
              ? "answered"
              : ask.dismissed
                ? "dismissed"
                : "open",
          age_ms: Math.max(0, at - ask.at),
          question: ask.question.split(/\r?\n/, 1)[0]!,
        }));
    }
    case "ask withdraw": {
      let ask;
      if (params.key !== undefined) {
        if (params.id !== undefined)
          usage("use either a question ID or a cause key");
        const key = text(params.key, "the cause key", 512);
        if (!actor.verified)
          refused("cause keys require a verified asking pane");
        const retained = deps.ledger
          .get()
          .asks.filter(
            (entry) => entry.key === key && canWithdraw(entry.actor, actor),
          )
          .reverse();
        ask = retained.find((entry) => !entry.withdrawn) ?? retained[0];
        if (!ask)
          return notFound(
            "no retained question for this asking terminal and cause key",
          );
      } else {
        const id = text(params.id, "the question ID");
        ask = deps.ledger.ask(id);
        if (!ask) return notFound(`no question ${id}`);
      }
      const id = ask.id;
      if (!canWithdraw(ask.actor, actor))
        refused("only the verified asker can withdraw its question");
      if (ask.withdrawn) return ask;
      deps.publishLedger(
        await deps.ledger.update((document) => {
          document.asks.find((entry) => entry.id === id)!.withdrawn = {
            at: now(),
          };
        }),
        true,
      );
      return deps.ledger.ask(id);
    }
    case "ask": {
      const question = text(params.question, "the question");
      const hint = askQuestionHint(question);
      if (hint) usage(hint);
      const key =
        params.key === undefined
          ? undefined
          : text(params.key, "the cause key", 512);
      if (key && !actor.verified)
        refused("cause keys require a verified asking pane");
      const options = Array.isArray(params.options)
        ? params.options.map((option) =>
            text(option, "an option", LEDGER_LIMITS.option),
          )
        : [];
      if (options.length > LEDGER_LIMITS.options)
        usage(`at most ${LEDGER_LIMITS.options} options`);
      // Identity lookup may wait. Recheck keys/allowances inside the serialized
      // ledger mutation, so concurrent requests cannot bypass admission.
      const asker = await placeAsker(deps.hosts(), actor);
      // Owner alerts go through Herdr's toasts; a herdr-core asker has none,
      // so its alert goes through the Herdr connection that alerts the owner
      // (owner-alert-connection.ts), never the default when that is herdr-core.
      const notificationConnection =
        asker.connection_id && !deps.core?.()?.has(asker.connection_id)
          ? asker.connection_id
          : deps.ownerAlertConnectionId
            ? deps.ownerAlertConnectionId()
            : deps.defaultConnectionId();
      if (key) {
        const known = deps.ledger
          .get()
          .asks.find(
            (ask) =>
              ask.key === key && !ask.withdrawn && sameAsker(ask.actor, actor),
          );
        if (known) return known;
      }
      const open = deps.ledger.openAsks().asks;
      if (open.length >= LEDGER_LIMITS.asks)
        questionCap("too many open questions");
      // Verified terminals each have their own allowance; unverified callers,
      // whatever they claim, share one.
      const bucket = (entry: CliActor) =>
        entry.verified
          ? (questionAskerKey(entry) ??
            `${entry.connection_id}\u0000${entry.pane_id}`)
          : "unverified";
      if (
        open.filter((entry) => bucket(entry.actor) === bucket(actor)).length >=
        LEDGER_LIMITS.asksPerActor
      )
        questionCap(`you have ${LEDGER_LIMITS.asksPerActor} open questions`);
      const recipient = await deps.captureRecipient?.(asker);
      const runtimes = deps.askRuntimes?.(asker) ?? [];
      let id = await deps.ledger.nextId("q");
      let created = true;
      deps.publishLedger(
        await deps.ledger.update(
          (document) => {
            if (key) {
              const retained = document.asks.find(
                (ask) =>
                  ask.key === key &&
                  !ask.withdrawn &&
                  sameAsker(ask.actor, actor),
              );
              if (retained) {
                id = retained.id;
                created = false;
                return;
              }
            }
            const pending = document.asks.filter((ask) => !askClosed(ask));
            if (pending.length >= LEDGER_LIMITS.asks)
              questionCap("too many open questions");
            if (
              pending.filter((ask) => bucket(ask.actor) === bucket(actor))
                .length >= LEDGER_LIMITS.asksPerActor
            )
              questionCap(
                `you have ${LEDGER_LIMITS.asksPerActor} open questions`,
              );
            document.asks.push({
              id,
              at: now(),
              actor: asker,
              ...(recipient ? { recipient } : {}),
              ...(runtimes.length ? { runtimes } : {}),
              question,
              ...(key ? { key } : {}),
              options,
              owner_only: params.owner_only === true,
            });
          },
          () =>
            created
              ? [
                  {
                    kind: "ask.created",
                    record_id: id,
                    recovery: "repeatable",
                    target: notificationConnection
                      ? { connection_id: notificationConnection }
                      : null,
                  },
                ]
              : [],
        ),
        true,
      );
      // The service dispatches the atomically enqueued attention entry.
      return { id, created };
    }
    case "ask get": {
      const id = text(params.id, "the question ID");
      const wait = Math.min(
        ASK_WAIT_MAX_MS,
        Math.max(0, Number(params.wait_ms) || 0),
      );
      const until = now() + wait;
      let ask = deps.ledger.ask(id);
      // Hold the call a while (the CLI's --wait asks again), not forever,
      // and not past the service's stop.
      while (ask && !askClosed(ask) && now() < until && !deps.signal?.aborted) {
        await pause(500, deps.signal);
        ask = deps.ledger.ask(id);
      }
      return ask ?? notFound(`no question ${id}`);
    }
    case "ask acknowledge": {
      if (!deps.acknowledgeAnswer)
        refused("Answer acknowledgement is unavailable");
      if (!Number.isSafeInteger(params.attempt) || Number(params.attempt) < 0)
        usage("an acknowledgement needs the observed attempt");
      return deps.acknowledgeAnswer!(
        text(params.id, "the question ID"),
        text(params.occurrence, "the answer occurrence"),
        params.attempt as number,
        actor,
      );
    }
    case "ask answer": {
      const id = text(params.id, "the question ID");
      const answer = text(params.answer, "the answer");
      const ask = deps.ledger.ask(id);
      if (!ask) notFound(`no question ${id}`);
      if (ask!.withdrawn) refused(`${id} was withdrawn`);
      if (ask!.dismissed) refused(`${id} was dismissed by the owner`);
      if (ask!.owner_only) refused("only the owner answers this, in World");
      // An answer from an agent must come from a pane World has placed,
      // and never from the agent that asked.
      if (!actor.verified)
        refused("only the owner or a verified agent answers questions");
      if (isQuestionAsker(ask!, actor))
        refused("an agent cannot answer its own question");
      if (ask!.answer) refused(`${id} is already answered`);
      deps.publishLedger(
        await (deps.recordAnswer
          ? deps.recordAnswer(id, answer, actor)
          : answerAsk(deps.ledger, id, answer, actor.label, now())),
        true,
      );
      return deps.ledger.ask(id);
    }
  }
}

/** Record an answer; returns the ledger revision. Used by the CLI and by World. */
export function answerAsk(
  ledger: LedgerStore,
  id: string,
  answer: string,
  by: string,
  at: number,
  recheck?: () => void,
) {
  return ledger.update((document) => {
    recheck?.();
    const ask = document.asks.find((entry) => entry.id === id);
    if (!ask) throw new CliError("not_found", `no question ${id}`);
    if (ask.withdrawn) throw new CliError("refused", `${id} was withdrawn`);
    if (ask.dismissed)
      throw new CliError("refused", `${id} was dismissed by the owner`);
    if (ask.answer) throw new CliError("refused", `${id} is already answered`);
    ask.answer = { text: answer, at, by };
  });
}

/**
 * The owner closes an open question without answering it; returns the
 * ledger revision. The asker's `--wait` ends with `dismissed`, and a keyed
 * cause stays closed, as an answered one does, until the asker withdraws it.
 */
export function dismissAsk(
  ledger: LedgerStore,
  id: string,
  by: string,
  at: number,
  allFromAsker = false,
  recheck?: () => void,
) {
  return ledger.update((document) => {
    recheck?.();
    const ask = document.asks.find((entry) => entry.id === id);
    if (!ask) throw new CliError("not_found", `no question ${id}`);
    if (allFromAsker) {
      const key = questionAskerKey(ask.actor);
      if (!key)
        throw new CliError(
          "refused",
          "bulk dismissal needs a verified terminal",
        );
      for (const entry of document.asks) {
        if (!askClosed(entry) && questionAskerKey(entry.actor) === key)
          entry.dismissed = { at, by };
      }
      return;
    }
    if (ask.withdrawn) throw new CliError("refused", `${id} was withdrawn`);
    if (ask.answer) throw new CliError("refused", `${id} is already answered`);
    ask.dismissed ??= { at, by };
  });
}
