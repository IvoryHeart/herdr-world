import { afterEach, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { UsageError } from "../../cli/command";
import { runWorldCommand } from "../../cli/world";
import { createTestCli } from "../../cli/test-context";
import { cli } from "./cli";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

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

test("share names the file the system reads at the path: `link/..` is the link's parent, never the text's", () => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "share-cli-")));
  roots.push(work);
  mkdirSync(join(work, "real", "inner"), { recursive: true });
  writeFileSync(join(work, "real", "abc.txt"), "original");
  writeFileSync(join(work, "abc.txt"), "other");
  symlinkSync(join(work, "real", "inner"), join(work, "nestedlink"));
  const written = join(work, "nestedlink") + "/../abc.txt";
  const [named] = agent.parse([written]).params.paths as string[];
  // The bytes a program reading the path finds are the ones World copies.
  expect(readFileSync(written, "utf8")).toBe("original");
  expect(named).toBe(join(work, "real", "abc.txt"));
  expect(readFileSync(named!, "utf8")).toBe("original");
  // A name that is a folder is no file.
  for (const folder of [
    `${work}/real/..`,
    `${work}/real/.`,
    `${work}/real/`,
    // Nor is a file named as one: reading these fails, so nothing is shared.
    `${work}/abc.txt/`,
    `${work}/abc.txt/.`,
  ])
    expect(() => agent.parse([folder])).toThrow("name a file, not a folder");
});

test("share ls on a terminal prints its own lines through the whole runner, and JSON keeps the records", async () => {
  const run = async (result: unknown, args: string[], tty: boolean) => {
    const out = createTestCli();
    expect(
      await runWorldCommand(
        "share",
        args,
        out.context,
        async () => ({ ok: true, result }),
        tty,
      ),
    ).toBe(0);
    return out.output;
  };
  expect(await run({ shares: [] }, ["ls"], true)).toEqual(["(none)"]);
  const entry = {
    id: "share-0123456789abcdef0123",
    agent_id: "a-1",
    name: "shot.png",
    kind: "image",
    size: 2048,
    caption: "Before vs after",
    state: "shared",
    shared_at: 0,
    expires_at: 86_400_000,
    source: "/work/shot.png",
    url: "http://127.0.0.1:8787/api/world/shares/share-0123456789abcdef0123",
  };
  expect(await run({ shares: [entry] }, ["ls"], true)).toEqual([
    'share-0123456789abcdef0123  shared  shot.png  2.0 KB  "Before vs after"',
  ]);
  const [json] = await run({ shares: [entry] }, ["ls", "--json"], true);
  expect(JSON.parse(json!).result).toEqual({ shares: [entry] });
});
