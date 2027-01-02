import { expect, test } from "bun:test";
import { LateFacts } from "./late-facts";

/** A scheduler whose timers fire when told to. */
function timers() {
  const due = new Set<() => void>();
  return {
    scheduler: {
      schedule(run: () => void) {
        due.add(run);
        return { cancel: () => void due.delete(run) };
      },
    },
    fire() {
      for (const run of [...due]) {
        due.delete(run);
        run();
      }
    },
  };
}
const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};

test("a slow fact never holds a later read; it is told of when it changed", async () => {
  const time = timers();
  const late: string[] = [];
  const facts = new LateFacts<string>({
    scheduler: time.scheduler,
    late: (id) => late.push(id),
  });
  // The host's first read waits for everything.
  expect([
    ...(await facts.read("alpha", 1, new Map([["a", async () => "one"]]), 4)),
  ]).toEqual([["a", "one"]]);
  const slow = Promise.withResolvers<string>();
  const reading = facts.read(
    "alpha",
    1,
    new Map([["a", () => slow.promise]]),
    4,
  );
  await turns();
  time.fire();
  // What was known is published meanwhile.
  expect((await reading).get("a")).toBe("one");
  expect(late).toEqual([]);
  slow.resolve("two");
  await turns();
  expect(late).toEqual(["alpha"]);
  expect(
    (await facts.read("alpha", 1, new Map([["a", async () => "two"]]), 4)).get(
      "a",
    ),
  ).toBe("two");
  // Nothing new: no further read is asked for.
  expect(late).toEqual(["alpha"]);
});

test("reads during a pass share one more, the newest; passes never overlap", async () => {
  const time = timers();
  const facts = new LateFacts<string>({ scheduler: time.scheduler });
  await facts.read("alpha", 1, new Map([["a", async () => "one"]]), 4);
  const asked: string[] = [];
  const gate = Promise.withResolvers<string>();
  const ask = (name: string, answer: Promise<string>) =>
    facts.read(
      "alpha",
      1,
      new Map([
        [
          "a",
          () => {
            asked.push(name);
            return answer;
          },
        ],
      ]),
      4,
    );
  const reads = [
    ask("first", gate.promise),
    ask("second", Promise.resolve("second")),
    ask("third", Promise.resolve("third")),
  ];
  await turns();
  time.fire();
  await Promise.all(reads);
  expect(asked).toEqual(["first"]);
  gate.resolve("first");
  await turns();
  expect(asked).toEqual(["first", "third"]);
});

test("an unanswered fact keeps the last one; an agent gone or a new generation forgets it", async () => {
  const facts = new LateFacts<string>({});
  const one = async () => "one";
  await facts.read(
    "alpha",
    1,
    new Map([
      ["a", one],
      ["b", one],
    ]),
    4,
  );
  const kept = await facts.read(
    "alpha",
    1,
    new Map([["a", async () => undefined]]),
    4,
  );
  expect([...kept]).toEqual([["a", "one"]]);
  const replaced = await facts.read(
    "alpha",
    2,
    new Map([["a", async () => undefined]]),
    4,
  );
  expect(replaced.size).toBe(0);
});
