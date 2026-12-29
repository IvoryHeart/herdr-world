/** Count escaped JSON and metadata while retaining the longest recent suffix. */
export function serializeEvidence(
  output: Record<string, unknown>[],
  kind: string,
  limit: number,
  warning: string,
) {
  const json = JSON.stringify(output);
  if (json.length <= limit || (kind !== "terminal" && kind !== "history"))
    return json;
  const row = output[0]!;
  row.truncated = true;
  row.warning = warning;
  function retain(size: number, select: (length: number) => void) {
    let low = 0,
      high = size;
    while (low < high) {
      const length = Math.ceil((low + high) / 2);
      select(length);
      if (JSON.stringify(output).length <= limit) low = length;
      else high = length - 1;
    }
    select(low);
    return low;
  }
  let target = row;
  if (kind === "history") {
    const messages = row.messages as Record<string, unknown>[];
    const count = retain(messages.length, (n) => {
      row.messages = messages.slice(messages.length - n);
    });
    if (count || !messages.length) return JSON.stringify(output);
    // Even one turn is too large. Keep a valid response and its newest text.
    target = messages.at(-1)!;
    row.messages = [target];
  }
  const text = String(target.text ?? "");
  retain(text.length, (n) => {
    target.text = text.slice(text.length - n);
  });
  return JSON.stringify(output);
}
