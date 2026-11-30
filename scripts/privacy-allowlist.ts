/** Reviewed value-level exceptions only. Never exempt an entire file or line.
 * Additions to this list need the same review as the guard itself. */
// Reuse already-published upstream attribution only in this generated artifact.
// Values come from main's published baseline, never from the current additions.
export const publishedAttributionFile = "DEPENDENCY_LICENSES.md";
// Exact public identities emitted by Dependabot's standard signoff/coauthor.
// Metadata only, and only for GitHub-verified Dependabot PR events.
export const dependabotMetadataEmails = new Set([
  ["support", "github.com"].join("@"),
  ["49699333+dependabot[bot]", "users.noreply.github.com"].join("@"),
]);
// Owner-approved #1325: preserve get-tsconfig/resolve-pkg-maps' MIT copyright.
// Owner-confirmed #1017 package copyright addresses use the same value policy.
// These exact addresses are allowed only in publishedAttributionFile and commit identities.
export const reviewedAttributionEmails = new Set([
  ["hiroki.osame", "gmail.com"].join("@"),
  ["eliverlara", "gmail.com"].join("@"),
  ["development", "svengreb.de"].join("@"),
]);
export const reservedEmailDomain =
  /^(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|net)|example|invalid|test|localhost)$/i;
export const syntheticHomeUsers = new Set([
  "<user>",
  "<username>",
  "example",
  "test-user",
  "$USER",
  "${USER}",
]);
// This unquoted Python binding holds 'release-walk-synthetic-password'. Keep
// the exception scoped to that binding in its fixture, never quoted passwords.
export const syntheticWorldPasswordBindings = new Map([
  ["scripts/release-walk/world.py", "PASSWORD"],
]);
const placeholderWords = new Set([
  "example",
  "placeholder",
  "redacted",
  "your-token",
  "your-password",
  "your-session-secret",
  "change-me",
  "test-token",
  "test-password",
]);
export function syntheticCredential(value: string): boolean {
  return (
    placeholderWords.has(value.toLowerCase()) ||
    /^<[^<>\s]+>$/.test(value) ||
    /^\$\{[^{}]+\}$/.test(value) ||
    /^\$[A-Z_][A-Z0-9_]*$/.test(value) ||
    /^([a-z0-9])\1{7,}$/i.test(value)
  );
}

// Owner-approved #1017 (2026-11-22): one synthetic home-path finding in
// immutable Roamgate history. The blob fixes the exact content; copies in any
// other commit, file or line remain subject to every rule.
export function reviewedHistoricalPrivacyFinding(
  commit: string,
  blob: string,
  file: string,
  line: number,
  rule: string,
): boolean {
  return (
    commit === "0cd2dcd88d00ed295373d9de1167eeab552b4826" &&
    blob === "d064839cec2b06b3a1675445d42ca9db9935d880" &&
    file === "web/src/agentPrompt.test.ts" &&
    line === 244 &&
    rule === "home-path"
  );
}
