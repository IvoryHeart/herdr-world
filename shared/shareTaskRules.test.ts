import { expect, test } from "bun:test";
import {
  allowedShareTaskActions,
  applyShareTaskAction,
  RUN_GOING,
  type ShareTaskAction,
  type ShareTaskOutcome,
} from "./shareTaskRules";
import type { Person, ShareTask } from "./shareTasks";

const devA: Person = { world: "a1b2c3d4e5f60718", name: "Dev A" };
const devB: Person = { world: "b1b2c3d4e5f60718", name: "Dev B" };
const devC: Person = { world: "c1b2c3d4e5f60718", name: "Dev C" };

const base: ShareTask = {
  id: "t-abcd1234",
  title: "Fix the login form",
  body: "",
  owner: devA,
  helpers: [],
  branch: "share/t-abcd1234",
  worktree: "/workspace/tasks/t-abcd1234",
  revision: 0,
};

function changed(outcome: ShareTaskOutcome): ShareTask {
  if (!("task" in outcome) || !outcome.task)
    throw new Error(`expected a changed task, got ${JSON.stringify(outcome)}`);
  return outcome.task;
}

const refusal = (outcome: ShareTaskOutcome) =>
  "refused" in outcome ? outcome.refused : null;

const apply = (task: ShareTask, me: Person, action: ShareTaskAction) =>
  applyShareTaskAction(task, me, action);

test("a handover sets the owner only when the offered person accepts", () => {
  const offered = changed(
    apply(base, devA, { kind: "offer", to: devB, at: 5 }),
  );
  expect(offered.owner).toEqual(devA);
  expect(offered.offer).toEqual({ to: devB, at: 5 });
  expect(offered.revision).toBe(1);
  // Not yet accepted: Dev A stays the owner and Dev B starts nothing.
  expect(
    refusal(apply(offered, devB, { kind: "claim_run", help: false, at: 6 })),
  ).toContain("Only the task's owner");
  expect(refusal(apply(offered, devC, { kind: "accept" }))).toBe(
    "This task was not offered to you.",
  );
  const accepted = changed(apply(offered, devB, { kind: "accept" }));
  expect(accepted.owner).toEqual(devB);
  expect("offer" in accepted).toBe(false);
  expect(accepted.revision).toBe(2);
});

test("accepting is refused while a run is going", () => {
  const running = changed(
    apply(
      changed(apply(base, devA, { kind: "offer", to: devB, at: 5 })),
      devA,
      { kind: "claim_run", help: false, at: 6 },
    ),
  );
  expect(refusal(apply(running, devB, { kind: "accept" }))).toBe(RUN_GOING);
  expect(refusal(apply(running, devA, { kind: "remove" }))).toBe(RUN_GOING);
  const over = changed(apply(running, devA, { kind: "end_run", startedAt: 6 }));
  expect(changed(apply(over, devB, { kind: "accept" })).owner).toEqual(devB);
});

test("only the owner offers, withdraws and removes; only the offered person declines", () => {
  const offered = changed(
    apply(base, devA, { kind: "offer", to: devB, at: 5 }),
  );
  expect(
    refusal(apply(base, devB, { kind: "offer", to: devC, at: 5 })),
  ).toContain("Only the task's owner");
  expect(refusal(apply(base, devA, { kind: "offer", to: devA, at: 5 }))).toBe(
    "You already own this task.",
  );
  expect(refusal(apply(offered, devB, { kind: "withdraw" }))).toContain(
    "owner",
  );
  expect(refusal(apply(base, devA, { kind: "withdraw" }))).toContain(
    "no offer",
  );
  expect(refusal(apply(offered, devC, { kind: "decline" }))).toContain(
    "not offered",
  );
  expect("offer" in changed(apply(offered, devB, { kind: "decline" }))).toBe(
    false,
  );
  expect("offer" in changed(apply(offered, devA, { kind: "withdraw" }))).toBe(
    false,
  );
  expect(refusal(apply(base, devB, { kind: "remove" }))).toContain("owner");
  expect(apply(base, devA, { kind: "remove" })).toEqual({ task: null });
});

test("help is recorded as help, and a helper runs only by choosing to help", () => {
  expect(refusal(apply(base, devA, { kind: "help" }))).toContain("You own");
  const helped = changed(apply(base, devB, { kind: "help" }));
  expect(helped.helpers).toEqual([devB]);
  expect(refusal(apply(helped, devB, { kind: "help" }))).toContain(
    "already help",
  );
  expect(
    refusal(apply(helped, devB, { kind: "claim_run", help: false, at: 7 })),
  ).toBe("Choose to help to start a run on this task.");
  const run = changed(
    apply(helped, devB, { kind: "claim_run", help: true, at: 7 }),
  );
  expect(run.run).toEqual({ by: devB, help: true, startedAt: 7 });
  expect(run.owner).toEqual(devA);
  // An owner's own run is never help, even when asked as help.
  expect(
    changed(apply(base, devA, { kind: "claim_run", help: true, at: 7 })).run
      ?.help,
  ).toBe(false);
  // Accepting drops the new owner from the helpers.
  const handed = changed(
    apply(helped, devA, { kind: "offer", to: devB, at: 8 }),
  );
  expect(changed(apply(handed, devB, { kind: "accept" })).helpers).toEqual([]);
});

test("one run at a time; a run is bound to its terminal and ended by its claim", () => {
  const helped = changed(apply(base, devB, { kind: "help" }));
  const run = changed(
    apply(helped, devA, { kind: "claim_run", help: false, at: 7 }),
  );
  expect(
    refusal(apply(run, devB, { kind: "claim_run", help: true, at: 8 })),
  ).toBe("Dev A is running this task; one run at a time.");
  expect(
    refusal(
      apply(run, devA, { kind: "bind_run", startedAt: 1, terminal: "x" }),
    ),
  ).toContain("no longer");
  const bound = changed(
    apply(run, devA, { kind: "bind_run", startedAt: 7, terminal: "c:1" }),
  );
  expect(bound.run?.terminal).toBe("c:1");
  expect(
    refusal(apply(bound, devA, { kind: "end_run", startedAt: 1 })),
  ).toContain("no longer");
  expect(
    "run" in changed(apply(bound, devA, { kind: "end_run", startedAt: 7 })),
  ).toBe(false);
});

test("a task takes a bounded number of helpers", () => {
  let task = base;
  for (let n = 0; n < 8; n += 1)
    task = changed(
      apply(
        task,
        { world: `d${n}b2c3d4e5f60718`, name: `Dev ${n}` },
        { kind: "help" },
      ),
    );
  expect(refusal(apply(task, devC, { kind: "help" }))).toContain(
    "at most 8 helpers",
  );
});

test("a person is offered exactly the changes the rules would accept", () => {
  expect(allowedShareTaskActions(base, devA)).toEqual(["offer", "remove"]);
  expect(allowedShareTaskActions(base, devB)).toEqual(["help"]);
  const offered = { ...base, offer: { to: devB, at: 1 } };
  expect(allowedShareTaskActions(offered, devA)).toEqual([
    "offer",
    "withdraw",
    "remove",
  ]);
  expect(allowedShareTaskActions(offered, devB)).toEqual([
    "accept",
    "decline",
    "help",
  ]);
  expect(allowedShareTaskActions(offered, devC)).toEqual(["help"]);
});

test("a going run takes away remove and accept, and a helper or full task takes away help", () => {
  const running = {
    ...base,
    offer: { to: devB, at: 1 },
    run: { by: devA, help: false, startedAt: 2 },
  };
  expect(allowedShareTaskActions(running, devA)).toEqual(["offer", "withdraw"]);
  expect(allowedShareTaskActions(running, devB)).toEqual(["decline", "help"]);
  const helped = { ...base, helpers: [devB] };
  expect(allowedShareTaskActions(helped, devB)).toEqual([]);
  const full = {
    ...base,
    helpers: Array.from({ length: 8 }, (_, i) => ({
      world: `d${i}b2c3d4e5f60718`,
      name: `Dev ${i}`,
    })),
  };
  expect(allowedShareTaskActions(full, devC)).toEqual([]);
});
