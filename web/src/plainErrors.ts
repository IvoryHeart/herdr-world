/**
 * Plain words for error text the browser shows a person (#1847). Errors
 * reach the browser as programmer text: an RPC code before its message
 * (`plugin_not_found: plugin not found`) or a lower-case reason
 * (`connection changed during upload`). Toasts and upload rows show the
 * sentence from here and keep the raw text one step away, behind Details.
 */

/** Known reasons, matched without their code prefix, case-insensitively. */
const KNOWN: readonly (readonly [RegExp, string])[] = [
  [/^connection changed during upload$/i, "The connection changed."],
  [
    /^upload target changed (during upload|while choosing files)(\. reopen chat and retry\.?)?$/i,
    "The window it was for changed.",
  ],
  [/^upload target is not open$/i, "The window it was for is closed."],
  [/^this pane's composer closed$/i, "The message box closed."],
  [/^upload failed: network error$/i, "The network dropped."],
  [/^upload cancelled$/i, "The upload was cancelled."],
  [
    /^response connection identity mismatch$/i,
    "The host answered for another connection.",
  ],
];

/** Codes whose own message is not the plainest way to say it. */
const CODES: Readonly<Record<string, string>> = {
  plugin_not_found: "That plugin is not installed on this host.",
};

const CODE_PREFIX = /^([a-z][a-z0-9]*(?:_[a-z0-9]+)+):\s*(.*)$/s;

function sentence(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const first = trimmed[0]!.toUpperCase() + trimmed.slice(1);
  return /[.!?…]$/.test(first) ? first : `${first}.`;
}

/**
 * The plain sentence for an error message. `hidden` says it dropped a code
 * or reworded a known reason, so the caller keeps the raw text reachable.
 */
export function plainError(raw: string): { text: string; hidden: boolean } {
  const trimmed = raw.trim();
  const coded = CODE_PREFIX.exec(trimmed);
  const code = coded?.[1];
  const rest = coded ? coded[2]! : trimmed;
  const known = KNOWN.find(([pattern]) => pattern.test(rest.trim()))?.[1];
  const text =
    (code && CODES[code]) || known || sentence(rest) || sentence(trimmed);
  return { text, hidden: Boolean(code || known) };
}
