import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { UsageError } from "../../cli/command";
import { cli } from "./cli";

const agent = cli[0]!.agent!;

test("share resolves each file in the agent's own folder and keeps the caption", () => {
  expect(
    agent.parse(["shot.png", "/work/b.pdf", "--caption", "Before vs after"]),
  ).toEqual({
    command: "share",
    params: {
      paths: [resolve("shot.png"), "/work/b.pdf"],
      caption: "Before vs after",
    },
    json: undefined as never,
  });
  expect(agent.parse(["ls", "--json"])).toEqual({
    command: "share ls",
    params: {},
    json: true,
  });
  // A file named ls is shared as ./ls.
  expect(agent.parse(["./ls"]).params).toEqual({ paths: [resolve("ls")] });
});

test("share without files, with too many or with a long caption is a usage error", () => {
  expect(() => agent.parse([])).toThrow(UsageError);
  expect(() =>
    agent.parse(Array.from({ length: 11 }, (_, i) => `f${i}.png`)),
  ).toThrow(UsageError);
  expect(() => agent.parse(["a.png", "--caption", "x".repeat(501)])).toThrow(
    UsageError,
  );
  expect(() => agent.parse(["ls", "extra"])).toThrow(UsageError);
});

test("human output names each file and its link, or (none)", () => {
  expect(
    agent.human!({
      agent_id: "a-1",
      shares: [
        {
          id: "share-0123456789abcdef0123",
          name: "shot.png",
          kind: "image",
          size: 2048,
          shared_at: 0,
          expires_at: 86_400_000,
          url: "http://127.0.0.1:8787/api/world/shares/share-0123456789abcdef0123",
        },
      ],
    }),
  ).toBe(
    "Shared 1 file in your Chat; the copies expire in 24 hours:\n  shot.png  image  2.0 KB  http://127.0.0.1:8787/api/world/shares/share-0123456789abcdef0123",
  );
  expect(agent.human!({ shares: [] })).toBe("(none)");
});
