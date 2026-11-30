import { withoutTitleSpinner } from "../../../shared/titleActivity";
import {
  boundedCodePointPrefix,
  boundedOptionalText,
} from "../../../shared/worldNames";

export { boundedOptionalText };

export function boundedLabel(value: unknown, fallback: string) {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim();
  return normalized ? boundedCodePointPrefix(normalized, 100) : fallback;
}

export function agentThreadTitle(
  value: unknown,
  agent: unknown,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = withoutTitleSpinner(value)
    .replace(/^[\s·*•]+/u, "")
    .split(" | ")[0]
    ?.trim();
  if (!cleaned) return undefined;
  if (
    typeof agent === "string" &&
    cleaned.toLowerCase() === agent.toLowerCase()
  )
    return undefined;
  return boundedCodePointPrefix(cleaned, 120);
}
