import * as fs from "node:fs/promises";
import { join } from "node:path";
import { USAGE_TOKEN_HARNESSES } from "../../../../shared/usageHarnesses";

/** Synthetic busy week for collector regressions and the offline preview.
 * Callers own and remove the scratch home; never use a real harness root. */
export async function writeUsageWeekFixture(home: string, now: number) {
  for (const harness of USAGE_TOKEN_HARNESSES) {
    for (let index = 0; index < 140; index++) {
      const at = now - Math.floor(index / 20) * 86400000 - 1000;
      const timestamp = new Date(at).toISOString();
      const id = `synthetic-${harness}-${index}`;
      const records =
        harness === "claude"
          ? [
              {
                type: "assistant",
                sessionId: id,
                timestamp,
                message: {
                  id,
                  model: "model-a",
                  content: "PRIVATE_SENTINEL",
                  usage: { input_tokens: 10, output_tokens: 3 },
                },
              },
            ]
          : harness === "codex"
            ? [
                { type: "session_meta", payload: { id } },
                { type: "turn_context", payload: { model: "model-a" } },
                {
                  type: "event_msg",
                  timestamp,
                  payload: {
                    type: "token_count",
                    info: {
                      total_token_usage: { input_tokens: 10, output_tokens: 3 },
                      last_token_usage: { input_tokens: 10, output_tokens: 3 },
                    },
                  },
                },
              ]
            : harness === "pi"
              ? [
                  { type: "session", id },
                  {
                    type: "message",
                    id,
                    timestamp,
                    message: {
                      role: "assistant",
                      model: "model-a",
                      usage: { input: 10, output: 3 },
                    },
                  },
                ]
              : [
                  {
                    sessionId: id,
                    type: "gemini",
                    id,
                    timestamp,
                    model: "model-a",
                    tokens: { input: 10, output: 3 },
                  },
                ];
      const directory =
        harness === "claude"
          ? ".claude/projects/synthetic"
          : harness === "codex"
            ? ".codex/sessions/synthetic"
            : harness === "pi"
              ? ".pi/agent/sessions/synthetic"
              : ".gemini/tmp/synthetic/chats";
      const path = join(home, directory, `session-${index}.jsonl`);
      await fs.mkdir(join(path, ".."), { recursive: true });
      await fs.writeFile(
        path,
        records.map((record) => JSON.stringify(record)).join("\n") + "\n",
      );
      await fs.utimes(path, new Date(at), new Date(at));
    }
  }
}
