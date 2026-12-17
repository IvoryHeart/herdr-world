/**
 * What an agent's peek shows, in every spatial view (Town, the World view):
 * its pane, its message and report, a waiting agent's question and one-tap
 * answers, whether it can be answered here, and its desk colour. The views
 * keep only where the card stands and what their gestures add.
 */

import type { HerdrOfficeProjection } from "../../herdrOfficeProjection";
import type { OfficeAgent } from "../../officeProjectionTypes";
import { useShownReport } from "../../shownReport";
import {
  resolveTerminal,
  type TerminalColor,
  type TerminalColors,
} from "../../terminalColor";
import { setTerminalColor } from "../../useTerminalColors";
import type { WorldObject } from "../../worldObject";
import { townDeskColorTarget } from "../placeKeys";
import {
  sendTownReply,
  townChoices,
  townLeaf,
  townQuestion,
  townScreenLines,
  useTownScreen,
} from "./townChat";

export type PeekToast = (kind: "ok" | "error", text: string) => void;

/** The peeked agent's pane, message, report, question and answers. */
export function useAgentPeek(
  world: WorldObject,
  agent: OfficeAgent | undefined,
) {
  const leaf = townLeaf(world, agent?.nodeId);
  // The screen is read only for a waiting agent's question and answers; the
  // peek's message comes from Chat's conversation read model.
  const blocked = agent?.semanticStatus === "blocked";
  const screen = useTownScreen(leaf, Boolean(agent) && blocked, 2_000);
  // The peek's report and its stop: Mark reviewed names only that stop.
  const report = useShownReport(
    leaf,
    Boolean(agent),
    agent?.semanticStatus === "done",
  );
  const canReply = Boolean(leaf) && !!agent?.canOpenInSpaces && !agent.stale;
  // Answers come only from the question at the bottom of a waiting screen.
  const choices = blocked ? townChoices(townScreenLines(screen, 12)) : [];
  const question = blocked
    ? townQuestion(townScreenLines(screen), choices.length > 0 && canReply)
        .question
    : [];
  return {
    leaf,
    report,
    conversation: report.conversation,
    canReply,
    choices,
    question,
  };
}

/** Sends `text` (or Enter) to the agent's pane and says how it went. */
export async function sendPeekReply(
  leaf: ReturnType<typeof townLeaf>,
  label: string,
  text: string,
  submit: boolean,
  toast: PeekToast,
) {
  if (!leaf) return false;
  try {
    await sendTownReply(leaf, text, submit);
    toast("ok", text ? `Sent to ${label}` : `Pressed Enter for ${label}`);
    return true;
  } catch (cause) {
    toast(
      "error",
      `Not sent to ${label}: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    return false;
  }
}

/** The peeked agent's desk colour: its terminal's, shared across World. */
export function peekDeskColor(
  office: HerdrOfficeProjection,
  terminalColors: TerminalColors,
  agentKey: string,
) {
  const deskKey = office.paneRoster.find(
    ({ device }) => device.agentKey === agentKey,
  )?.device.deskKey;
  const desk = deskKey
    ? office.deskRoster.find(({ desk }) => desk.key === deskKey)?.desk
    : null;
  const target = desk ? townDeskColorTarget(office, desk) : null;
  if (!target) return null;
  const { color, own } = resolveTerminal(terminalColors, target);
  return {
    current: color,
    // Only the tab's own colour can be reset; a workspace's is not its.
    custom: own,
    onColor: (next: TerminalColor | null) =>
      void setTerminalColor(target, next),
  };
}
