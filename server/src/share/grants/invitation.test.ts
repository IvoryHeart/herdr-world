import { expect, test } from "bun:test";
import { parseInvite } from "../../../../shared/shareGrants";
import { INVITE_PERSON } from "../../storage/share-store";
import { inviteDigest } from "../peer/handler";
import { INVITE_LIFETIME_MS } from "../peer/protocol";
import { base32, newInvitation, newInvitePerson } from "./invitation";

const encode = (text: string) => base32(new TextEncoder().encode(text));

test("base32 is RFC 4648's, lower case and unpadded", () => {
  expect(["", "f", "fo", "foo", "foob", "fooba", "foobar"].map(encode)).toEqual(
    ["", "my", "mzxq", "mzxw6", "mzxw6yq", "mzxw6ytb", "mzxw6ytboi"],
  );
});

test("an invitation's link carries its secret once; World keeps only its digest and a day's life", () => {
  const endpoint = "e".repeat(64);
  const { link, record } = newInvitation(
    { uid: `s-${"a".repeat(26)}`, endpoint, network: "internet" },
    1_000,
  );
  const invite = parseInvite(link)!;
  expect(invite).toMatchObject({ endpoint, network: "internet" });
  // 32 random bytes are 52 base32 characters.
  expect(invite.secret).toMatch(/^[a-z2-7]{52}$/);
  expect(record).toEqual({
    hash: inviteDigest(invite.secret),
    expiresAt: 1_000 + INVITE_LIFETIME_MS,
  });
  expect(JSON.stringify(record)).not.toContain(invite.secret);
  const again = newInvitation(
    { uid: invite.uid, endpoint, network: "none" },
    1_000,
  );
  expect(parseInvite(again.link)!.secret).not.toBe(invite.secret);
});

test("an offer's person is random and well formed", () => {
  const people = new Set(Array.from({ length: 200 }, newInvitePerson));
  expect(people.size).toBe(200);
  for (const person of people) expect(person).toMatch(INVITE_PERSON);
});
