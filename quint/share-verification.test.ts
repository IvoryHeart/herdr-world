import { expect, test } from "bun:test";
import { assertNamedRuns, expectKilledAt } from "./share-verification";

const AT = "share-task.handoverOnlyWhenAccepted: step 4:";

test("a mutant counts as killed only by a failure at its named step", async () => {
  await expectKilledAt(
    "share-false-accept",
    async () => {
      throw new Error(`${AT} owner`);
    },
    AT,
  );
});

test("a labelled setup exception is not mutation evidence", async () => {
  // The replay never reached the step: the scenario's label alone used to
  // be enough to count the control as exercised.
  await expect(
    expectKilledAt(
      "share-false-accept",
      async () => {
        throw new Error("share-task.handoverOnlyWhenAccepted setup: create");
      },
      AT,
    ),
  ).rejects.toThrow(
    "was not killed at share-task.handoverOnlyWhenAccepted: step 4",
  );
});

test("a failure at another step, an unlabelled error or a surviving mutant is not evidence", async () => {
  for (const thrown of [
    new Error("share-task.handoverOnlyWhenAccepted: step 2: offer landed"),
    new Error("share-task.handoverOnlyWhenAccepted: step 40: owner"),
    new TypeError("cannot read properties of undefined"),
  ])
    await expect(
      expectKilledAt(
        "share-false-accept",
        async () => {
          throw thrown;
        },
        AT,
      ),
    ).rejects.toThrow("was not killed at");
  await expect(
    expectKilledAt("share-false-accept", async () => "fine", AT),
  ).rejects.toThrow("production control share-false-accept survived");
});

test("named runs are matched by name, not by count", () => {
  const log = (names: string[]) =>
    `  share_task_ownership\n${names.map((name) => `    \x1b[32mok\x1b[39m ${name}Test passed 1 test(s)`).join("\n")}\n\n  ${names.length} passing (30ms)\n`;
  assertNamedRuns("m", log(["one", "two"]), ["one", "two"]);
  // The same count with a renamed run, a missing run, or a failing one.
  expect(() =>
    assertNamedRuns("m", log(["one", "three"]), ["one", "two"]),
  ).toThrow("the named runs that passed are not the scenarios");
  expect(() => assertNamedRuns("m", log(["one"]), ["one", "two"])).toThrow();
  expect(() =>
    assertNamedRuns("m", `${log(["one", "two"])}  1 failing\n`, ["one", "two"]),
  ).toThrow("a named run failed");
});
