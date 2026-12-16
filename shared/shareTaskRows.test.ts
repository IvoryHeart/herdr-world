import { expect, test } from "bun:test";
import {
  shareTaskLine,
  shareTaskPeople,
  shareTaskRows,
  shareTasksNotice,
} from "./shareTaskRows";
import type { ShareTasksAt } from "./shareTasks";

const devA = { world: "a1b2c3d4e5f60718", name: "Dev A" };
const devB = { world: "b1b2c3d4e5f60718", name: "Dev B" };

const list: ShareTasksAt = {
  connection_id: "box",
  generation: 1,
  state: "ready",
  as_of: 5,
  revision: 2,
  tasks: [
    {
      id: "t-aaaa1111",
      title: "Fix the login form",
      body: "",
      owner: devA,
      offer: { to: devB, at: 3 },
      helpers: [devB],
      branch: "share/t-aaaa1111",
      worktree: "/workspace/tasks/t-aaaa1111",
      run: { by: devB, help: true, terminal: "box:1", startedAt: 4 },
      revision: 3,
    },
  ],
};

test("each viewer sees the same task, with what is theirs marked", () => {
  const [forA] = shareTaskRows(list, devA);
  const [forB] = shareTaskRows(list, devB);
  expect(forA).toMatchObject({
    mine: true,
    offeredToMe: false,
    helping: false,
  });
  expect(forB).toMatchObject({ mine: false, offeredToMe: true, helping: true });
  expect(forB?.running).toEqual({ by: "Dev B", help: true, mine: true });
  expect(shareTaskLine(forA!)).toBe(
    "Fix the login form — Dev A (you) · offered to Dev B · helpers: Dev B · running: Dev B helping",
  );
  expect(shareTaskLine(forB!)).toBe(
    "Fix the login form — Dev A · offered to Dev B (you) · helpers: Dev B · running: Dev B helping",
  );
});

test("a list being read or unavailable says so", () => {
  expect(shareTasksNotice(list)).toBeNull();
  expect(shareTasksNotice({ state: "reading" })).toContain("Reading");
  expect(shareTasksNotice({ state: "unavailable", reason: "Busy." })).toBe(
    "Busy. Shown as last read; nothing can be started from them.",
  );
});

test("a handover can go only to people the published tasks already name, once each, never to oneself", () => {
  const devC = { world: "c1b2c3d4e5f60718", name: "Dev C" };
  expect(shareTaskPeople(list, devA)).toEqual([devB]);
  expect(shareTaskPeople(list, devB)).toEqual([devA]);
  const more: ShareTasksAt = {
    ...list,
    tasks: [
      ...list.tasks,
      {
        ...list.tasks[0]!,
        id: "t-bbbb2222",
        owner: devC,
        offer: undefined,
        run: undefined,
        helpers: [devB, devA],
      },
    ],
  };
  expect(shareTaskPeople(more, devA).map((p) => p.name)).toEqual([
    "Dev B",
    "Dev C",
  ]);
  expect(shareTaskPeople({ ...list, tasks: [] }, devA)).toEqual([]);
});
