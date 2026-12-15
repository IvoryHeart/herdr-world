import type { HostGrouping } from "../../../../shared/hostGrouping";
import {
  endpointFingerprint,
  formatInvite,
  INVITATION_PERSON,
  type PublishedShare,
  type PublishedShareInvite,
} from "../../../../shared/shareGrants";
import { running } from "./sharing.fixture";

/** The sharer's and the other person's Worlds: synthetic endpoint ids. */
export const SHARER_ENDPOINT = "66edc0e730063f1b".repeat(4);
export const SHARER_PRINT = endpointFingerprint(SHARER_ENDPOINT);
export const PERSON_PRINT = endpointFingerprint("0a1b2c3d4e5f6071".repeat(4));

/** A one-time invitation link as the service words it: synthetic. */
export const INVITE = formatInvite({
  uid: `s-${"a".repeat(26)}`,
  endpoint: SHARER_ENDPOINT,
  secret: "a".repeat(52),
  network: "none",
});

/** A public login key line and its fingerprint: synthetic, no one's key. */
export const LOGIN_KEY = `ssh-ed25519 ${"A".repeat(68)}`;
export const KEY_PRINT = `ssh-ed25519 SHA256:${"k".repeat(43)}`;

/** A share this World made, its invitation still open. */
export const offered: PublishedShare = {
  uid: `s-${"a".repeat(26)}`,
  role: "owner",
  engine: "docker",
  share_id: running.shareId,
  access: "shared-account",
  network: "none",
  state: "active",
  generation: 1,
  revision: 3,
  person: INVITATION_PERSON,
  scopes: ["ask"],
  grant: "offered",
  invite_expires_at: 1_000_000,
};

/** The same offer once a World opened the link: waiting for Allow. */
export const asking: PublishedShare = {
  ...offered,
  pending: {
    member: { world: "w-dev-b", name: "Dev B" },
    endpoint: PERSON_PRINT,
    asked_at: 999_000,
  },
};

export const accepted: PublishedShare = {
  ...offered,
  grant: "accepted",
  person: PERSON_PRINT,
  member: { world: "w-dev-b", name: "Dev B" },
  invite_expires_at: undefined,
};

export const revoked: PublishedShare = {
  ...accepted,
  uid: `s-${"d".repeat(26)}`,
  state: "revoked",
  grant: "revoked",
  generation: 2,
};

/** Someone else's share this World accepted. */
export const received: PublishedShare = {
  ...accepted,
  uid: `s-${"c".repeat(26)}`,
  role: "recipient",
  person: SHARER_PRINT,
  member: { world: "w-dev-a", name: "Dev A" },
};

/** Someone else's share this World joined, waiting for them to allow it. */
export const joining: PublishedShare = {
  ...received,
  uid: `s-${"f".repeat(26)}`,
  grant: "offered",
};

/** The same share after its sharer ended it, its host still in this World. */
export const ended: PublishedShare = {
  ...received,
  uid: `s-${"e".repeat(26)}`,
  state: "revoked",
  grant: "revoked",
  connection_id: "shared-box",
};

/** The grouping World publishes once the running container is connected. */
/** The service's decision: the running box can be invited to. */
export const boxInvite: PublishedShareInvite = {
  targets: [
    {
      connection_id: "box",
      generation: 1,
      container_id: "c-1",
      label: running.shareId,
      network: "none",
    },
  ],
  why: "",
};

export const groupedBox: Pick<HostGrouping, "hosts"> = {
  hosts: [
    {
      key: "container:box",
      label: running.shareId,
      members: [
        { connection_id: "box", runtime: "herdr-core", label: running.shareId },
      ],
      share: {
        shareId: running.shareId,
        role: "owner",
        access: "shared-account",
        engine: "docker",
      },
    },
  ],
};
