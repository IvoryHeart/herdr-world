import { expect, test } from "bun:test";
import { inviteTargets, shareRows } from "./sharesModel";
import {
  accepted,
  ended,
  groupedBox,
  offered,
  received,
  revoked,
} from "./shareGrant.fixture";
import { running, stopped } from "./sharing.fixture";

test("a share says who shares what with whom, where it stands, and what is allowed", () => {
  const [row] = shareRows([offered]);
  expect(row?.headline).toBe("You share pair-box with dev-b@example.com");
  expect(row?.status).toBe("Waiting for dev-b@example.com to accept");
  expect(row?.permissions).toBe("They may: See the share, Answer questions");
  expect(row?.mayChange).toBe(true);
  expect(row?.mayShowInvitation).toBe(true);
});

test("an accepted share can change but no longer shows its invitation", () => {
  const [row] = shareRows([accepted]);
  expect(row?.status).toBe("Accepted");
  expect(row?.mayChange).toBe(true);
  expect(row?.mayShowInvitation).toBe(false);
});

test("a revoked share and a received one change nothing", () => {
  const [got, ended] = shareRows([revoked, received]);
  expect(got?.headline).toBe("dev-a@example.com shares pair-box with you");
  expect(got?.mayChange).toBe(false);
  expect(ended?.headline).toBe("You shared pair-box with dev-b@example.com");
  expect(ended?.status).toBe("Revoked");
  expect(ended?.mayChange).toBe(false);
});

test("a share that doesn't open the container says so, and not as a fault", () => {
  const [closed, open] = shareRows([
    { ...received, scopes: ["view", "ask"] },
    { ...received, scopes: ["view", "join"] },
  ]);
  expect(closed?.status).toBe(
    "Accepted; dev-a@example.com has not let you open the container",
  );
  expect(open?.status).toBe("Accepted");
});

test("a share someone else ended offers only to take its host out, while it has one", () => {
  const removed = { ...ended, connection_id: undefined };
  const [row, gone] = shareRows([ended, removed]);
  expect(row).toMatchObject({
    headline: "dev-a@example.com shared pair-box with you",
    mayRemove: true,
    mayAnswer: false,
    mayChange: false,
  });
  expect(gone?.mayRemove).toBe(false);
  expect(
    shareRows([received, { ...revoked, connection_id: "box" }]).map(
      ({ mayRemove }) => mayRemove,
    ),
  ).toEqual([false, false]);
});

test("shares that ended sort after the live ones", () => {
  expect(shareRows([revoked, received]).map((row) => row.share.uid)).toEqual([
    received.uid,
    revoked.uid,
  ]);
  expect(shareRows(undefined)).toEqual([]);
});

test("only a running, connected, unshared container can be invited to", () => {
  expect(inviteTargets([running], groupedBox, [])).toEqual({
    targets: [{ connectionId: "box", label: "pair-box" }],
    why: "",
  });
  expect(inviteTargets([running], groupedBox, [offered]).why).toContain(
    "already shared",
  );
  expect(inviteTargets([running], undefined, []).why).toContain(
    "not connected",
  );
  expect(inviteTargets([stopped], groupedBox, []).why).toBe(
    "Start a shared container first.",
  );
  // A revoked share frees the container again.
  expect(inviteTargets([running], groupedBox, [revoked]).targets).toHaveLength(
    1,
  );
});
