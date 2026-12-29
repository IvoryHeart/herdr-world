import type { TurnReceipt } from "./handoffs";
import type { WorldLeafObject } from "./worldObject";
import { worldSearchWords, worldTextMatches } from "./worldSearch";

/**
 * The harness's thread title, the harness unless it is already the agent's
 * name (World's `leaf.name`), and the model: what the agent is doing and
 * runs on.
 */
export function agentRuntime(leaf: WorldLeafObject) {
  return [
    leaf.terminalTitle,
    leaf.name === leaf.agentLabel ? null : leaf.agentLabel,
    leaf.pane.facts?.harness_folder?.label,
    leaf.modelLabel,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The folder an agent works in, which tells same-named tabs apart. */
export function agentFolder(leaf: WorldLeafObject) {
  const cwd = leaf.pane.foreground_cwd ?? leaf.pane.cwd;
  if (!cwd) return null;
  const parts = cwd.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || cwd;
}

export function where(leaf: WorldLeafObject) {
  return [leaf.hostLabel, leaf.spaceLabel, leaf.tabLabel, agentFolder(leaf)]
    .filter(Boolean)
    .join(" › ");
}

/**
 * Whether an agent matches every word of a search across the things an
 * operator remembers: its name, harness, workspace, tab, folder, request and
 * report.
 */
export function matchesQuery(
  leaf: WorldLeafObject,
  receipt: TurnReceipt | null,
  query: string,
  question = "",
) {
  const words = worldSearchWords(query);
  if (!words.length) return true;
  const haystack = [
    leaf.agentName,
    leaf.terminalTitle,
    leaf.agentLabel,
    leaf.pane.facts?.harness_folder?.label,
    leaf.modelLabel,
    leaf.label,
    leaf.spaceLabel,
    leaf.tabLabel,
    agentFolder(leaf),
    leaf.taskSummary,
    receipt?.ask,
    receipt?.report,
    question,
  ]
    .filter(Boolean)
    .join("\n")
    .toLocaleLowerCase();
  return worldTextMatches(haystack, words);
}
