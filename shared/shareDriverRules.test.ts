import { expect, test } from "bun:test";
import {
  applyShareDriverAction,
  type ShareDriverAction,
  type SharedOccupant,
  scopesFor,
} from "./shareDriverRules";
import { SHARE_DRIVER_LIMITS, type SharedTerminal } from "./shareDrivers";

const devA = { world: "a1b2c3d4e5f60718", name: "Dev A" };
const devB = { world: "b1b2c3d4e5f60718", name: "Dev B" };
const devC = { world: "c1b2c3d4e5f60718", name: "Dev C" };
const run = { owner: devA, task: "t-abcd1234", startedAt: 10 };
const agent: SharedOccupant = { kind: "agent", run };
const shell: SharedOccupant = { kind: "shell" };
const idle: SharedTerminal = { terminal: "term-1", revision: 0 };
const lease = "aaaabbbbccccdddd";

const take = (
  occupant: SharedOccupant,
  extra: Partial<Extract<ShareDriverAction, { kind: "take" }>> = {},
): ShareDriverAction => ({
  kind: "take",
  scopes: ["drive:prompt"],
  lease,
  occupant,
  lapsed: false,
  ...extra,
});

const entryAfter = (
  entry: SharedTerminal,
  me: typeof devA,
  action: ShareDriverAction,
) => {
  const outcome = applyShareDriverAction(entry, me, action, entry.revision + 1);
  if ("refused" in outcome) throw new Error(outcome.refused);
  return outcome.entry;
};
const refusal = (
  entry: SharedTerminal,
  me: typeof devA,
  action: ShareDriverAction,
) => {
  const outcome = applyShareDriverAction(entry, me, action, 9);
  return "refused" in outcome ? outcome.refused : null;
};

test("anyone may take a plain shell; a second driver is refused until it lapses", () => {
  const driven = entryAfter(idle, devB, take(shell));
  expect(driven).toEqual({
    terminal: "term-1",
    revision: 1,
    driver: { by: devB, scopes: ["drive:prompt"], lease, beat: 0 },
  });
  expect(refusal(driven, devA, take(shell))).toBe(
    "Dev B is driving this terminal; one driver at a time.",
  );
  expect(
    entryAfter(driven, devA, take(shell, { lapsed: true })).driver?.by,
  ).toEqual(devA);
  // The driver takes again to change the scopes.
  expect(
    entryAfter(driven, devB, take(shell, { scopes: ["drive:approve"] })).driver
      ?.scopes,
  ).toEqual(["drive:approve"]);
});

test("another person's agent needs its owner's agreement, for that run, person and scope", () => {
  expect(refusal(idle, devB, take(agent))).toContain(
    "Dev A has not agreed to you driving it",
  );
  expect(entryAfter(idle, devA, take(agent)).driver?.agent).toEqual(run);
  const agreed = entryAfter(idle, devA, {
    kind: "agree",
    to: devB,
    scopes: ["drive:prompt"],
    occupant: agent,
  });
  expect(entryAfter(agreed, devB, take(agent)).driver).toMatchObject({
    by: devB,
    agent: run,
  });
  expect(refusal(agreed, devC, take(agent))).toContain("has not agreed");
  expect(
    refusal(
      agreed,
      devB,
      take(agent, { scopes: ["drive:prompt", "drive:approve"] }),
    ),
  ).toBe("Dev A agreed to you driving this agent for prompts only.");
  // A later run in the same terminal was never agreed to.
  const later = { kind: "agent", run: { ...run, startedAt: 11 } } as const;
  expect(refusal(agreed, devB, take(later))).toContain("has not agreed");
});

test("an agent no task accounts for is driven by nobody", () => {
  const unknown = { kind: "agent", run: null } as const;
  for (const action of [
    take(unknown),
    { kind: "agree", to: devB, scopes: ["drive:prompt"], occupant: unknown },
  ] as const)
    expect(refusal(idle, devA, action)).toContain("whose agent this is");
});

test("only the owner agrees and withdraws, never to themselves or for a shell", () => {
  const agree = (to: typeof devA, occupant: SharedOccupant) =>
    ({ kind: "agree", to, scopes: ["drive:prompt"], occupant }) as const;
  expect(refusal(idle, devB, agree(devC, agent))).toContain("Only the agent's");
  expect(refusal(idle, devA, agree(devA, agent))).toContain("your own agent");
  expect(refusal(idle, devA, agree(devB, shell))).toContain("plain shell");
  const agreed = entryAfter(idle, devA, agree(devB, agent));
  expect(refusal(agreed, devB, { kind: "withdraw" })).toContain("no agreement");
  const driven = entryAfter(agreed, devB, take(agent));
  // Withdrawn, the driver stays until their own World has stopped.
  const withdrawn = entryAfter(driven, devA, { kind: "withdraw" });
  expect(withdrawn.driver?.by).toEqual(devB);
  expect(
    refusal(withdrawn, devB, { kind: "renew", lease, occupant: agent }),
  ).toContain("has not agreed");
});

test("only the driver releases; a released terminal keeps its agreement only", () => {
  const driven = entryAfter(idle, devB, take(shell));
  expect(refusal(driven, devA, { kind: "release" })).toContain("not driving");
  expect(refusal(idle, devA, { kind: "release" })).toContain("not driving");
  expect(entryAfter(driven, devB, { kind: "release" })).toEqual({
    terminal: "term-1",
    revision: 2,
  });
});

test("a renewal raises only the beat, for the same lease and occupant", () => {
  const driven = entryAfter(idle, devB, take(shell));
  const renew = (occupant: SharedOccupant, held = lease) =>
    ({ kind: "renew", lease: held, occupant }) as const;
  expect(entryAfter(driven, devB, renew(shell))).toEqual({
    ...driven,
    driver: { ...driven.driver!, beat: 1 },
  });
  expect(refusal(driven, devB, renew(shell, "zzzzbbbbccccdddd"))).toContain(
    "not driving",
  );
  expect(refusal(driven, devB, renew(agent))).toContain("changed");
  const last = {
    ...driven,
    driver: { ...driven.driver!, beat: SHARE_DRIVER_LIMITS.beat },
  };
  expect(entryAfter(last, devB, renew(shell)).driver?.beat).toBe(0);
});

test("each input needs the scope of what it can do", () => {
  expect(scopesFor("message", agent)).toEqual(["drive:prompt"]);
  expect(scopesFor("answer", agent)).toEqual(["drive:approve"]);
  expect(scopesFor("typed", agent)).toEqual(["drive:prompt", "drive:approve"]);
  for (const kind of ["message", "answer", "typed"] as const)
    expect(scopesFor(kind, shell)).toEqual(["drive:prompt"]);
});
