import { expect, test } from "bun:test";
import {
  accepted,
  asking,
  ended,
  joining,
  offered,
  PERSON_PRINT,
  received,
  revoked,
  SHARER_PRINT,
} from "./shareGrant.fixture";
import { shareRows } from "./sharesModel";

test("an open invitation says so, and offers a new link but no Allow", () => {
  const [row] = shareRows([offered]);
  expect(row?.headline).toBe("You share pair-box with the person you invite");
  expect(row?.status).toBe("Invitation sent; waiting for them to open it");
  expect(row?.permissions).toBe("They may: Answer questions");
  expect(row?.mayChange).toBe(true);
  expect(row?.mayInviteAgain).toBe(true);
  expect(row?.mayAnswerJoin).toBe(false);
  expect(
    shareRows([{ ...offered, invite_expires_at: undefined }])[0]?.status,
  ).toBe("No open invitation; invite again");
});

test("a World that opened the link waits for Allow or Deny", () => {
  const [row] = shareRows([asking]);
  expect(row?.status).toBe(
    `Dev B (World ${PERSON_PRINT}) wants to join container pair-box`,
  );
  expect(row?.mayAnswerJoin).toBe(true);
  expect(row?.mayInviteAgain).toBe(true);
});

test("an accepted share can change but offers no new link", () => {
  const [row] = shareRows([accepted]);
  expect(row?.headline).toBe(
    `You share pair-box with Dev B (World ${PERSON_PRINT})`,
  );
  expect(row?.status).toBe("Accepted");
  expect(row?.mayChange).toBe(true);
  expect(row?.mayInviteAgain).toBe(false);
  expect(row?.mayAnswerJoin).toBe(false);
});

test("the person who joined waits for the sharer to allow it, and may stop waiting", () => {
  const [row] = shareRows([joining]);
  expect(row?.status).toBe(
    `Waiting for Dev A (World ${SHARER_PRINT}) to allow`,
  );
  expect(row?.mayWithdraw).toBe(true);
  expect(row?.mayAnswer).toBe(false);
  expect(row?.mayChange).toBe(false);
});

test("a revoked share and a received one change nothing", () => {
  const [got, ended] = shareRows([revoked, received]);
  expect(got?.headline).toBe(
    `Dev A (World ${SHARER_PRINT}) shares pair-box with you`,
  );
  expect(got?.mayChange).toBe(false);
  expect(got?.mayWithdraw).toBe(false);
  expect(ended?.headline).toBe(
    `You shared pair-box with Dev B (World ${PERSON_PRINT})`,
  );
  expect(ended?.status).toBe("Revoked");
  expect(ended?.mayChange).toBe(false);
});

test("a share that doesn't open the container says so, and not as a fault", () => {
  const [closed, open] = shareRows([
    { ...received, scopes: ["ask"] },
    { ...received, scopes: ["join"] },
  ]);
  expect(closed?.status).toBe(
    `Accepted; Dev A (World ${SHARER_PRINT}) has not let you open the container`,
  );
  expect(open?.status).toBe("Accepted");
});

test("a share someone else ended offers only to take its host out, while it has one", () => {
  const removed = { ...ended, connection_id: undefined };
  const [row, gone] = shareRows([ended, removed]);
  expect(row).toMatchObject({
    headline: `Dev A (World ${SHARER_PRINT}) shared pair-box with you`,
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
