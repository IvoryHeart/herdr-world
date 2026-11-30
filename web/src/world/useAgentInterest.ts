import { useMemo, useSyncExternalStore } from "react";
import { type Interest, interestKey } from "../../../shared/interest";
import {
  DEFAULT_INTEREST_DESCRIPTION,
  NO_INTEREST,
  type WorldInterest,
} from "../../../shared/worldInterest";
import {
  type BoardDocumentStore,
  sharedBoardStore,
} from "./board/boardDocument";
import { worldRuntimeStore } from "./runtimeStore";
import { setChimeInterestSource } from "../chimes/chimeCenter";

/**
 * Each agent's interest as World publishes it (shared/worldInterest.ts), for
 * chimes, toasts and the Inspector's Watching / Muted / Focused control. The
 * browser derives none of it.
 */

export type AgentInterest = {
  interestOf(connectionId: string, terminalId: string): Interest;
  overrideOf(connectionId: string, terminalId: string): Interest | null;
  descriptionOf(connectionId: string, terminalId: string): string;
  /**
   * Whether a focused agent is reachable now, so that only focused agents
   * chime. A focus on a host that is offline or gone does not count; it
   * applies again when the host is back.
   */
  anyFocused: boolean;
};

/** The published interest as the views and chimes ask about it. */
export function agentInterest(published: WorldInterest): AgentInterest {
  const of = (connectionId: string, terminalId: string) =>
    published.terminals[interestKey(connectionId, terminalId)];
  return {
    interestOf: (connectionId, terminalId) =>
      of(connectionId, terminalId)?.value ?? "watching",
    overrideOf: (connectionId, terminalId) =>
      of(connectionId, terminalId)?.override ?? null,
    descriptionOf: (connectionId, terminalId) =>
      of(connectionId, terminalId)?.description ?? DEFAULT_INTEREST_DESCRIPTION,
    anyFocused: published.any_focused,
  };
}

/** The replica's interest, one object per published value. */
export function createAgentInterestReader(
  runtime: Pick<
    typeof worldRuntimeStore,
    "get" | "subscribe"
  > = worldRuntimeStore,
) {
  let previous: WorldInterest | undefined;
  let value = agentInterest(NO_INTEREST);
  const get = () => {
    const published = runtime.get().interest ?? NO_INTEREST;
    if (published !== previous) {
      previous = published;
      value = agentInterest(published);
    }
    return value;
  };
  return { get, subscribe: runtime.subscribe };
}

/** Only a new published interest re-renders consumers. */
export function useAgentInterest(): AgentInterest {
  const reader = useMemo(() => createAgentInterestReader(), []);
  return useSyncExternalStore(reader.subscribe, reader.get, reader.get);
}

/** Connect the published interest to chime and notice decisions. */
export function startAgentChimeInterest(
  runtime: Pick<
    typeof worldRuntimeStore,
    "get" | "subscribe"
  > = worldRuntimeStore,
) {
  const reader = createAgentInterestReader(runtime);
  setChimeInterestSource({
    interestOf: (connectionId, terminalId) =>
      reader.get().interestOf(connectionId, terminalId),
    anyFocused: () => reader.get().anyFocused,
  });
  return () => setChimeInterestSource(null);
}

/** Watch, mute or focus an agent's terminal. */
export function setAgentInterest(
  connectionId: string,
  terminalId: string,
  interest: Interest | null,
  store: BoardDocumentStore = sharedBoardStore(),
) {
  return store.patch([
    {
      op: "interest.set",
      key: interestKey(connectionId, terminalId),
      interest,
    },
  ]);
}
