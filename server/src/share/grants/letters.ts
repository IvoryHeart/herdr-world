/**
 * The questions agents asked in containers other people share with this
 * World, as its own Post office lists them (openspec share-world, D7, tasks
 * 4.1 and 4.3). Nothing can dial this World, so it asks each sharer's World
 * for the questions open there, with the scope `ask` only, and gives that
 * World this person's answer or dismissal, which closes the question there.
 *
 * Everything in a letter is another person's and untrusted: it is bounded
 * and cleaned here, marked as coming from outside, never relayed to another
 * World, and never delivered to anything on this computer. The sharer's World
 * alone delivers an answer, by its own rules, and never into a shell.
 */
import { asRecord } from "../../containers/engine-call";
import type { Scheduler } from "../../service/ports";
import type { ShareRecord, SharesPort } from "../../storage/share-store";
import type { PeerAsk } from "../../world/ask-peers";
import { type OutsideAsks, SHARED_ASKS } from "../../world/shared-ask";
import type { IdentityAdapter } from "../identity/identity";
import { callPeer, type PeerReply, type PeerSend } from "../peer/client";
import { CONTROL } from "../peer/questions";
import { PEER_LIMITS } from "../peer/protocol";

/** @internal */
export const LETTER_LIMITS = {
  pollMs: 15_000,
  /** How long questions stay listed while their World doesn't answer. */
  keptMs: 60_000,
  question: 4_000,
  options: 12,
  option: 400,
  name: 80,
} as const;

/** An id as a ledger makes it; nothing that could name something else. */
const ASK_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
/** The share, the revision of its grant the question was read under, and the question. */
const LETTER_ID = /^share~(s-[a-z0-9]+)~(\d{1,15})~([a-z0-9][a-z0-9_-]{0,63})$/;

/** Characters that act instead of being read: controls and text-direction overrides. */
const ACTING = new RegExp(
  `${CONTROL.source}|[\\u202a-\\u202e\\u2066-\\u2069]`,
  "gu",
);

/**
 * At most `length` characters of text that only says something, or null. A
 * question is shown as Markdown, so an image or a tag is broken up: a page
 * must not fetch what another person names just by showing their letter.
 */
function plainText(value: unknown, length: number): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .slice(0, length * 2)
    .replace(ACTING, " ")
    .replace(/!(?=\[)/g, "! ")
    .replace(/<(?=[a-z/!?])/gi, "< ")
    .trim();
  return [...text].slice(0, length).join("") || null;
}
const oneLine = (value: unknown, length: number): string | null =>
  plainText(value, length)?.replace(/\s+/g, " ") ?? null;

/** One question as their World listed it, or null when it is not one. */
function letter(
  share: ShareRecord,
  value: unknown,
  home: PeerAsk["home"],
): PeerAsk | null {
  const row = asRecord(value);
  const question = plainText(row?.question, LETTER_LIMITS.question);
  if (
    !row ||
    !question ||
    typeof row.id !== "string" ||
    !ASK_ID.test(row.id) ||
    typeof row.at !== "number" ||
    !Number.isSafeInteger(row.at) ||
    row.at < 0
  )
    return null;
  const actor = asRecord(row.actor);
  const asked =
    oneLine(actor?.name, LETTER_LIMITS.name) ??
    oneLine(actor?.label, LETTER_LIMITS.name);
  const options = Array.isArray(row.options) ? row.options : [];
  return {
    id: `share~${share.uid}~${share.revision}~${row.id}`,
    at: row.at,
    // Their World may have verified the asker; this one has not.
    actor: { label: asked ?? "An agent", verified: false },
    question,
    options: options
      .slice(0, LETTER_LIMITS.options)
      .flatMap((option) => oneLine(option, LETTER_LIMITS.option) ?? []),
    owner_only: false,
    home,
  };
}

/** Questions as read under one revision of the share. */
type Letters = { at: number; revision: number; asks: PeerAsk[] };

export function createShareLetters(ports: {
  shares: Pick<SharesPort, "get" | "list">;
  identity: Pick<IdentityAdapter, "locate">;
  send: PeerSend;
  scheduler: Scheduler;
  now(): number;
  /** The questions listed changed. */
  changed(): void;
}) {
  const held = new Map<string, Letters>();
  let shown = "[]";
  let stopped = false;
  let timer: { cancel(): void } | null = null;

  /** Whether this person may read and answer there, as far as World knows. */
  const open = (share: ShareRecord | null): share is ShareRecord =>
    share?.role === "recipient" &&
    share.state === "active" &&
    share.grant.scopes.includes("ask");
  /** Whether the share is still the one, grant and all, that was read. */
  const same = ({ uid, revision }: ShareRecord) =>
    ports.shares.get(uid)?.revision === revision;
  const list = () =>
    ports.shares
      .list()
      .filter(open)
      .flatMap(({ uid, revision }) => {
        const letters = held.get(uid);
        return letters?.revision === revision ? letters.asks : [];
      });
  const publish = () => {
    const next = JSON.stringify(list());
    if (next === shown) return;
    shown = next;
    ports.changed();
  };
  const call = async (
    share: ShareRecord,
    name: "asks.list" | "asks.answer" | "asks.dismiss",
    params: object,
  ): Promise<PeerReply> => {
    const { uid, port } = share;
    const { person, node } = share.grant;
    return node
      ? callPeer(ports, { uid, person, node, port }, name, params)
      : { kind: "unreachable", why: "This share has no computer yet." };
  };

  async function read(share: ShareRecord) {
    const { uid } = share;
    const reply = await call(share, "asks.list", {});
    // An answer to a question asked under an older grant is worth nothing.
    if (!same(share)) return;
    const asks = reply.kind === "ok" ? asRecord(reply.result)?.asks : null;
    if (Array.isArray(asks)) {
      const who = share.grant.member?.name ?? share.grant.person;
      const home = {
        name: `${oneLine(who, LETTER_LIMITS.name)}'s World (outside, untrusted)`,
        url: null,
      };
      held.set(uid, {
        at: ports.now(),
        revision: share.revision,
        asks: asks
          .slice(0, SHARED_ASKS)
          .flatMap((value) => letter(share, value, home) ?? []),
      });
      return;
    }
    const last = held.get(uid);
    const kept =
      reply.kind === "unreachable" &&
      last !== undefined &&
      ports.now() - last.at < LETTER_LIMITS.keptMs;
    if (!kept) held.delete(uid);
  }
  async function readAll() {
    const shares = ports.shares.list().filter(open);
    for (const uid of held.keys())
      if (!shares.some((share) => share.uid === uid)) held.delete(uid);
    await Promise.all(shares.map((share) => read(share)));
    if (!stopped) publish();
  }
  const schedule = () => {
    if (stopped) return;
    timer = ports.scheduler.schedule(
      () => readAll().finally(schedule),
      LETTER_LIMITS.pollMs,
    );
  };

  async function close(
    id: string,
    name: "asks.answer" | "asks.dismiss",
    params: object,
  ) {
    const [, uid = "", revision = "", ask = ""] = LETTER_ID.exec(id) ?? [];
    const share = ports.shares.get(uid);
    if (!open(share))
      throw new Error("This question's share no longer lets you answer.");
    if (String(share.revision) !== revision)
      throw new Error(
        "This share changed since the question was shown; look at it again.",
      );
    const reply = await call(share, name, { id: ask, ...params });
    await read(share);
    publish();
    if (reply.kind === "revoked") throw new Error("This share was revoked.");
    if (reply.kind !== "ok") throw new Error(reply.why);
  }

  const asks: OutsideAsks = {
    owns: (id) => id.startsWith("share~"),
    list,
    async answer(id, answer) {
      if (CONTROL.test(answer) || answer.length > PEER_LIMITS.answerCharacters)
        throw new Error("An answer is plain text of at most 4000 characters.");
      await close(id, "asks.answer", { answer });
    },
    dismiss: (id) => close(id, "asks.dismiss", {}),
  };
  return {
    asks,
    /** Reads now and then on; settles after the first read. */
    start: () => readAll().finally(schedule),
    stop() {
      stopped = true;
      timer?.cancel();
    },
  };
}
