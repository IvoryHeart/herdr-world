import type { HostGrouping } from "../../../../shared/hostGrouping";
import type {
  PublishedShare,
  PublishedShareInvite,
} from "../../../../shared/shareGrants";
import { running } from "./sharing.fixture";

/** An invitation as the service words it: synthetic. */
export const INVITE = `hw1.s-${"a".repeat(26)}.n${"b".repeat(8)}.4242.none`;

/** A public login key line and its fingerprint: synthetic, no one's key. */
export const LOGIN_KEY = `ssh-ed25519 ${"A".repeat(68)}`;
export const KEY_PRINT = `ssh-ed25519 SHA256:${"k".repeat(43)}`;

/** A share this World made and the other person has not accepted. */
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
  person: "dev-b@example.com",
  scopes: ["ask"],
  grant: "offered",
};

export const accepted: PublishedShare = { ...offered, grant: "accepted" };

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
  person: "dev-a@example.com",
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
