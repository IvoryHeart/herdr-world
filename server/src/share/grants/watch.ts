/**
 * How this World learns that a share it joined was allowed, changed or
 * revoked (openspec share-world, D14 and D15): nothing dials it, so it asks
 * the sharer's World every minute, and once soon after joining. Only that
 * World's own answer changes anything; one that can't be reached leaves the
 * share as it was, and the share says so (`problem`).
 */
import { SHARE_NETWORK_WORDS } from "../../../../shared/containerShare";
import { type Person, samePerson } from "../../../../shared/shareTasks";
import type { Scheduler } from "../../service/ports";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import { callPeer, type PeerCallPorts, type PeerReply } from "../peer/client";
import type { ShareHistory } from "./history";
import {
  boxOf,
  changeOf,
  parseShareTerms,
  revokedChange,
  type ShareTerms,
  whoOf,
} from "./share-record";
import type { SharedHosts } from "./shared-hosts";

const ACCEPTED_SHARES_POLL_MS = 60_000;
/** The first look after joining, so an Allow shows soon. */
const FIRST_LOOK_MS = 10_000;

export type AcceptedSharesPorts = PeerCallPorts & {
  shares: SharesPort;
  history: ShareHistory;
  scheduler: Scheduler;
  hosts: Pick<SharedHosts, "settle">;
  /** This World's person; null where shares have no tasks. */
  person(): Promise<Person | null>;
  publish(): void;
  log(message: string): void;
};

const UNREADABLE = "Their World answered in a form World can't read.";
const ANOTHER =
  "Their World describes another share than the one you accepted.";

/** Whether these terms are the share that was accepted, as it may now stand. */
function sameShare(share: ShareRecord, terms: ShareTerms, me: Person | null) {
  const { member, hostKey } = share.grant;
  return (
    terms.engine === share.engine &&
    terms.share_id === share.shareId &&
    terms.access === share.access &&
    terms.generation === share.generation &&
    (!terms.host_key || !hostKey || terms.host_key === hostKey) &&
    (!terms.member || !member || samePerson(terms.member, member)) &&
    !(terms.member && me && samePerson(terms.member, me))
  );
}

export function watchAcceptedShares(ports: AcceptedSharesPorts) {
  let stopped = false;
  let timer: { cancel(): void } | null = null;
  /** Why each share's World could not be asked, or was not believed. */
  const problems = new Map<string, string>();

  const tell = (uid: string, why: string | null) => {
    if ((problems.get(uid) ?? null) === why) return;
    if (why) problems.set(uid, why);
    else problems.delete(uid);
    ports.publish();
  };
  async function change(
    share: ShareRecord,
    command: string,
    what: { going: string; done: string },
    next: Parameters<SharesPort["put"]>[1],
  ) {
    const settle = await ports.history.begin({
      by: whoOf(share),
      command,
      summary: what.going,
    });
    await ports.shares.put(share.revision, next);
    await settle(what.done);
    ports.hosts.settle();
    ports.publish();
  }
  const ended = (share: ShareRecord) =>
    change(
      share,
      "share.revoke",
      {
        going: `Revoking ${boxOf(share)}`,
        done: `Revoked ${boxOf(share)}`,
      },
      revokedChange(share),
    );

  /** Takes up the scopes, network, name and host key the terms hold, if any is new. */
  async function follow(stored: ShareRecord, terms: ShareTerms) {
    let share = stored;
    if (terms.pending) return;
    if (share.grant.state === "offered") {
      const words = `${boxOf(share)}: ${whoOf(share)} let you in`;
      await change(
        share,
        "share.allow",
        { going: `Joining ${words}`, done: `Joined ${words}` },
        {
          ...changeOf(share),
          grant: {
            ...share.grant,
            state: "accepted",
            scopes: terms.scopes,
            member: terms.member ?? share.grant.member,
            hostKey: share.grant.hostKey ?? terms.host_key ?? null,
          },
        },
      );
      return;
    }
    if (terms.network !== share.network) {
      const words = `the network of ${boxOf(share)}: ${SHARE_NETWORK_WORDS[share.network].toLowerCase()} → ${SHARE_NETWORK_WORDS[terms.network].toLowerCase()}`;
      await change(
        share,
        "share.network",
        { going: `Changing ${words}`, done: `Changed ${words}` },
        { ...changeOf(share), network: terms.network },
      );
      // The rest is taken up from the share as now stored.
      const now = ports.shares.get(share.uid);
      if (!now || now.revision === share.revision) return;
      share = now;
    }
    const { grant } = share;
    const before = grant.scopes.join(", ");
    const after = terms.scopes.join(", ");
    const member = terms.member ?? grant.member;
    const hostKey = grant.hostKey ?? terms.host_key ?? null;
    const next = {
      ...changeOf(share),
      grant: { ...grant, scopes: terms.scopes, member, hostKey },
    };
    if (before !== after) {
      const words = `what you may do in ${boxOf(share)}: ${before} → ${after}`;
      await change(
        share,
        "share.scopes",
        { going: `Changing ${words}`, done: `Changed ${words}` },
        next,
      );
    } else if (member?.name !== grant.member?.name || hostKey !== grant.hostKey)
      await change(
        share,
        "share.details",
        {
          going: `Learning how ${boxOf(share)} is reached`,
          done: `Learned how ${boxOf(share)} is reached`,
        },
        next,
      );
  }

  async function check(share: ShareRecord) {
    const { node } = share.grant;
    if (node === null) return;
    const reply: PeerReply = await callPeer(
      ports,
      { uid: share.uid, endpoint: node },
      "share.state",
    );
    if (stopped) return;
    if (reply.kind === "revoked") {
      problems.delete(share.uid);
      return ended(share);
    }
    if (reply.kind !== "ok") return tell(share.uid, reply.why);
    const terms = parseShareTerms(reply.result);
    if (!terms) return tell(share.uid, UNREADABLE);
    if (!sameShare(share, terms, await ports.person()))
      return tell(share.uid, ANOTHER);
    await follow(share, terms);
    tell(share.uid, null);
  }

  const checkAll = async () => {
    const accepted = ports.shares
      .list()
      .filter(({ role, state }) => role === "recipient" && state === "active");
    await Promise.all(
      accepted.map((share) =>
        check(share).catch((error) =>
          ports.log(`An accepted share was not checked: ${String(error)}`),
        ),
      ),
    );
  };
  const schedule = () => {
    if (stopped) return;
    timer = ports.scheduler.schedule(
      () => checkAll().finally(schedule),
      ACCEPTED_SHARES_POLL_MS,
    );
  };

  return {
    /** Asks soon how one share stands, as after joining it. */
    checkSoon(uid: string) {
      if (stopped) return;
      ports.scheduler.schedule(() => {
        const share = ports.shares.get(uid);
        if (stopped || share?.role !== "recipient" || share.state !== "active")
          return;
        // Returned, as the minute's look is, so a scheduler may await it.
        return check(share).catch((error) =>
          ports.log(`A joined share was not checked: ${String(error)}`),
        );
      }, FIRST_LOOK_MS);
    },
    /** Why a share's World can't be asked now; null when it answered. */
    problem: (uid: string) => problems.get(uid) ?? null,
    /** Checks now and then every minute; settles after the first check. */
    start: () => checkAll().finally(schedule),
    stop() {
      stopped = true;
      timer?.cancel();
    },
  };
}
