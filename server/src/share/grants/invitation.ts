/**
 * One-time invitations (openspec share-world, D14): the link the sharer
 * sends, made fresh for each `create` and `invite_again`. The secret is 32
 * random bytes in base32 and goes only into the link, which only the
 * command's own answer carries; the sharer's World keeps its SHA-256 and
 * when it stops working, 24 hours on by World's clock. The first World that
 * opens it binds it.
 */
import { formatInvite, type Invite } from "../../../../shared/shareGrants";
import type { InviteRecord } from "../../storage/share-store";
import { inviteDigest } from "../peer/handler";
import { INVITE_LIFETIME_MS } from "../peer/protocol";

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** @internal RFC 4648 base32, lower case, without padding. */
export function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/** The person an offer names until a World is let in: `invite:` and 26 random characters. */
export const newInvitePerson = (): string =>
  `invite:${base32(crypto.getRandomValues(new Uint8Array(17))).slice(0, 26)}`;

/** A fresh invitation: the link to hand over once, and what World keeps of it. */
export function newInvitation(
  of: Omit<Invite, "secret">,
  now: number,
): { link: string; record: InviteRecord } {
  const secret = base32(crypto.getRandomValues(new Uint8Array(32)));
  return {
    link: formatInvite({ ...of, secret }),
    record: { hash: inviteDigest(secret), expiresAt: now + INVITE_LIFETIME_MS },
  };
}
