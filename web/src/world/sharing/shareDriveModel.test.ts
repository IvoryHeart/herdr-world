import { expect, test } from "bun:test";
import {
  drivenBy,
  driversOf,
  me,
  other,
  runningIn,
  served,
  tasksOf,
} from "./shareDrive.fixture";
import { accepted } from "./shareGrant.fixture";
import {
  shareDriveFromReplica,
  shareDriveOf as viewOf,
} from "./shareDriveModel";

/** The view of what a service, deciding as World's does, published. */
const shareDriveOf: typeof viewOf = (published, target) =>
  viewOf(
    {
      ...published,
      drivers: served(published.drivers, published.tasks, target),
    },
    target,
  );

const shell = { connectionId: "box", terminal: "term-1", agent: false };
const agent = { ...shell, agent: true };
const at = { connection_id: "box", generation: 4, terminal: "term-1" };
const TAKE_FIRST =
  "Take this terminal to drive it first: only a shared terminal's driver can type into it.";

test("a host that is not a shared container has no driving at all", () => {
  expect(
    shareDriveOf(
      { tasks: tasksOf(), drivers: driversOf() },
      {
        ...shell,
        connectionId: "ordinary",
      },
    ),
  ).toBeNull();
  expect(shareDriveOf({ tasks: undefined, drivers: null }, shell)).toBeNull();
  expect(shareDriveFromReplica({}, shell)).toBeNull();
});

test("a free plain shell is offered Drive, in words, and cannot be typed into yet", () => {
  const drive = shareDriveOf({ tasks: tasksOf(), drivers: driversOf() }, shell);
  expect(drive).toEqual({
    at,
    revision: 0,
    status: [],
    typing: false,
    reason: TAKE_FIRST,
    input: { prompt: TAKE_FIRST, approve: TAKE_FIRST, keys: TAKE_FIRST },
    offers: [{ kind: "take", scopes: ["drive:prompt", "drive:approve"] }],
    people: [],
  });
});

test("the driver may type and release; the status names them as you", () => {
  const drive = shareDriveOf(
    { tasks: tasksOf(), drivers: driversOf([drivenBy(me)]) },
    shell,
  );
  expect(drive?.typing).toBe(true);
  expect(drive?.reason).toBe("");
  expect(drive?.revision).toBe(5);
  expect(drive?.offers).toEqual([{ kind: "release" }]);
  expect(drive?.status).toEqual([
    "driven by Dev A (you) (prompts and approvals)",
  ]);
});

test("when someone else drives the view says who, in the rules' sentence, and offers nothing", () => {
  const drive = shareDriveOf(
    { tasks: tasksOf(), drivers: driversOf([drivenBy(other)]) },
    shell,
  );
  expect(drive?.typing).toBe(false);
  expect(drive?.reason).toBe(
    "Dev B is driving this terminal; one driver at a time.",
  );
  expect(drive?.offers).toEqual([]);
});

test("a lapsed driver no longer blocks", () => {
  const lapsed = drivenBy(other, {
    driver: {
      by: other,
      scopes: ["drive:prompt"],
      lapsed: true,
    },
  });
  const drive = shareDriveOf(
    { tasks: tasksOf(), drivers: driversOf([lapsed]) },
    shell,
  );
  expect(drive?.typing).toBe(false);
  expect(drive?.offers.map((offer) => offer.kind)).toEqual(["take"]);
});

test("an agent's owner may agree to a person the share names, and withdraw", () => {
  const tasks = tasksOf([runningIn("term-1")]);
  const free = shareDriveOf({ tasks, drivers: driversOf() }, agent);
  expect(free?.offers.map((offer) => offer.kind)).toEqual(["take", "agree"]);
  const agreement = {
    agent: { owner: me, task: "t-aaaa1111", startedAt: 10 },
    to: other,
    scopes: ["drive:prompt" as const],
  };
  const agreed = shareDriveOf(
    {
      tasks,
      drivers: driversOf([{ terminal: "term-1", revision: 2, agreement }]),
    },
    agent,
  );
  expect(agreed?.offers.map((offer) => offer.kind)).toEqual([
    "take",
    "agree",
    "withdraw",
  ]);
});

test("another person's agent says whose it is until they agree", () => {
  const mine = tasksOf([runningIn("term-1")]);
  const theirs = { ...mine, me: other };
  const drive = shareDriveOf({ tasks: theirs, drivers: driversOf() }, agent);
  expect(drive?.typing).toBe(false);
  expect(drive?.offers).toEqual([]);
  expect(drive?.reason).toContain("Dev A has not agreed to you driving it");
});

test("an agent no task names is driven by nobody, and says so", () => {
  const drive = shareDriveOf({ tasks: tasksOf(), drivers: driversOf() }, agent);
  expect(drive?.offers).toEqual([]);
  expect(drive?.reason).toContain("No task of this share says whose agent");
});

test("drivers not read, still being read or failed leave input off with the reason", () => {
  const tasks = tasksOf();
  expect(shareDriveOf({ tasks, drivers: null }, shell)?.reason).toBe(
    "World has not read who drives this shared container yet.",
  );
  expect(
    shareDriveFromReplica({ shareTasks: tasks, shareDrivers: "x" }, shell),
  ).toMatchObject({ typing: false, offers: [] });
  const failed = shareDriveOf(
    { tasks, drivers: driversOf([], "unavailable") },
    shell,
  );
  expect(failed).toMatchObject({
    typing: false,
    reason: "The container is busy.",
    offers: [],
  });
  const reading = shareDriveOf(
    { tasks, drivers: driversOf([], "reading") },
    shell,
  );
  expect(reading?.typing).toBe(false);
  expect(reading?.offers).toEqual([]);
});

test("a container that reconnected is not offered stale controls", () => {
  const moved = driversOf();
  moved.hosts[0] = { ...moved.hosts[0]!, generation: 3 };
  const drive = shareDriveOf({ tasks: tasksOf(), drivers: moved }, shell);
  expect(drive?.offers).toEqual([]);
  expect(drive?.typing).toBe(false);
});

test("the people to agree to are those the share names, not you", () => {
  const tasks = tasksOf([{ ...runningIn("term-1"), helpers: [other] }]);
  expect(shareDriveOf({ tasks, drivers: driversOf() }, agent)?.people).toEqual([
    other,
  ]);
});

test("the share's member can be agreed to before any task names them", () => {
  const drive = shareDriveFromReplica(
    {
      shareTasks: tasksOf(),
      shareDrivers: driversOf(),
      shares: [{ ...accepted, connection_id: "box", member: other }],
    },
    agent,
  );
  expect(drive?.people).toEqual([other]);
});

test("the view shows the service's decision for each kind of input, not its own (R3-9)", () => {
  const drivers = driversOf([drivenBy(me)]);
  drivers.hosts[0] = {
    ...drivers.hosts[0]!,
    actions: [
      {
        terminal: "term-1",
        offers: [{ kind: "release" }],
        why_not: null,
        input: {
          prompt: null,
          approve:
            "You drive this agent for prompts only; its questions wait for its owner.",
          keys: "You drive this agent for prompts only; its questions wait for its owner.",
        },
      },
    ],
  };
  const drive = viewOf({ tasks: tasksOf(), drivers }, agent);
  expect(drive?.typing).toBe(false);
  expect(drive?.input.prompt).toBeNull();
  expect(drive?.reason).toContain("prompts only");
  // A terminal the service published nothing for takes no input at all.
  const none = viewOf(
    { tasks: tasksOf(), drivers: driversOf([drivenBy(me)]) },
    shell,
  );
  expect(none?.typing).toBe(false);
  expect(none?.input).toEqual({
    prompt: expect.any(String),
    approve: expect.any(String),
    keys: expect.any(String),
  });
  expect(none?.offers).toEqual([]);
});

test("a terminal whose address is not known yet takes no input (R2-D5)", () => {
  const drive = viewOf(
    { tasks: tasksOf(), drivers: driversOf([drivenBy(me)]) },
    { ...shell, terminal: null },
  );
  expect(drive?.typing).toBe(false);
  expect(drive?.offers).toEqual([]);
});
