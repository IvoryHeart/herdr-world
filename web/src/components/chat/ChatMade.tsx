import { ExternalLink, Package, Paperclip } from "lucide-react";
import { useEffect, useState } from "react";
import { harnessName } from "../../../../shared/harnessLabels";
import { bridge } from "../../api";
import {
  ARTEFACT_KIND_LABELS,
  type ShelvedArtefact,
} from "../../../../shared/agentArtefacts";
import {
  artefactShelfState,
  requestArtefactShelf,
  useArtefactShelves,
} from "../../world/memory/artefactShelfClient";
import { madeSummary } from "../../world/memory/artefactShelfModel";
import { memoryHosts, useMemoryStore } from "../../world/memory/memoryClient";
import { openMemoryLibrary } from "../../world/memory/memoryEvents";
import "./chatMade.css";

/** What Chat's agent made, and the host generation the shelf was read at. */
export type ChatMade = {
  artefacts: readonly ShelvedArtefact[];
  generation: number | null;
};

const NOTHING: ChatMade = { artefacts: [], generation: null };

/**
 * What this Chat's agent made (#1327), from its host's Library shelf: the
 * same records the Library lists, never a copy of Chat's own. `changed`
 * (the conversation's latest change) asks for the shelf again, at most
 * once a minute.
 */
export function useChatMade(
  connectionId: string,
  paneId: string | undefined,
  changed: unknown,
): ChatMade {
  useMemoryStore();
  useArtefactShelves();
  const host = memoryHosts().find((one) => one.connection_id === connectionId);
  const hostKey = host
    ? `${host.connection_id}:${host.connection_generation}`
    : "";
  useEffect(() => {
    if (host && paneId) void requestArtefactShelf(host);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostKey, paneId, changed]);
  if (!host || !paneId) return NOTHING;
  const shelf = artefactShelfState(host)?.shelf;
  if (!shelf) return NOTHING;
  return {
    artefacts: shelf.artefacts.filter(
      (artefact) =>
        artefact.made_by.pane_id === paneId && artefact.gone_maker === null,
    ),
    // The shelf is this generation's: only it is ever asked about.
    generation: host.connection_generation,
  };
}

const openIn = (artefact: ShelvedArtefact, artefactId?: string) =>
  openMemoryLibrary({
    connectionId: artefact.made_by.connection_id,
    agentId: artefact.made_by.pane_id,
    wing: "artefacts",
    ...(artefactId ? { artefactId } : {}),
  });

/** Chat's "Made" summary: the count and latest ones, opening the Library. */
export function ChatMadeSummary({
  artefacts,
}: {
  artefacts: readonly ShelvedArtefact[];
}) {
  const summary = madeSummary(artefacts);
  if (!summary) return null;
  return (
    <button
      type="button"
      className="chat-made-summary"
      title="Open what it made in the Library"
      onClick={() => openIn(artefacts[0]!)}
    >
      <Package size={13} aria-hidden="true" />
      <b>Made {summary.count}</b>
      <span>{summary.latest.join(", ")}</span>
    </button>
  );
}

/**
 * A file the harness's own send-file tool named (`native_send`, #1837): it
 * reached only that harness's own client, so the card says so and offers
 * the owner Share to Chat, which copies it through World's share path once
 * World checks the call in the transcript. Nothing is copied unasked.
 */
function NativeSendCard({
  artefact,
  generation,
}: {
  artefact: ShelvedArtefact;
  generation: number | null;
}) {
  const [state, setState] = useState<
    { kind: "idle" | "sharing" | "shared" } | { kind: "failed"; error: string }
  >({ kind: "idle" });
  const harness = harnessName(artefact.made_by.agent);
  const path = artefact.where.type === "file" ? artefact.where.path : null;
  const share = async () => {
    const maker = artefact.made_by.session;
    if (generation === null || !path || !maker) {
      setState({
        kind: "failed",
        error:
          generation === null || !path
            ? "World does not show this host now."
            : "World can't tell which agent sent this file; ask the agent to run herdr-world share.",
      });
      return;
    }
    setState({ kind: "sharing" });
    try {
      // The send this card shows, read at this generation and made by this
      // agent: a later send, a reconnect or another agent never stands in.
      await bridge.call("world.shares.adopt", {
        connection_id: artefact.made_by.connection_id,
        connection_generation: generation,
        pane_id: artefact.made_by.pane_id,
        path,
        caption: artefact.caption ?? null,
        made_at: artefact.made_at,
        maker_session: maker,
      });
      setState({ kind: "shared" });
    } catch (error) {
      setState({
        kind: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
  return (
    <div
      className="chat-made-card chat-made-sent"
      data-artefact-id={artefact.id}
      data-sent-state={state.kind}
    >
      <Paperclip size={13} aria-hidden="true" />
      <span className="chat-made-sent-text">
        <span className="chat-made-title" title={path ?? artefact.title}>
          {artefact.title}
        </span>
        <span className="chat-made-sent-note">
          {state.kind === "shared"
            ? "Shared to Chat below."
            : state.kind === "failed"
              ? state.error
              : `Sent in ${harness}, not available here.`}
        </span>
        {artefact.caption ? (
          <span className="chat-made-sent-caption">{artefact.caption}</span>
        ) : null}
      </span>
      {state.kind === "shared" || artefact.exists === false ? null : (
        <button
          type="button"
          disabled={state.kind === "sharing"}
          onClick={() => void share()}
        >
          {state.kind === "sharing" ? "Sharing…" : "Share to Chat"}
        </button>
      )}
    </div>
  );
}

/** Each artefact as a small card at the time it was made, in its turn. */
export function chatMadeCards({ artefacts, generation }: ChatMade) {
  return artefacts.flatMap((artefact) =>
    artefact.made_at
      ? [
          {
            key: `made:${artefact.id}`,
            at: artefact.made_at,
            node:
              artefact.evidence === "native_send" ? (
                <NativeSendCard artefact={artefact} generation={generation} />
              ) : (
                <div
                  className={`chat-made-card${artefact.exists === false ? " is-gone" : ""}`}
                  data-artefact-id={artefact.id}
                >
                  <span className="chat-made-kind">
                    {ARTEFACT_KIND_LABELS[artefact.kind]}
                  </span>
                  <span className="chat-made-title" title={artefact.title}>
                    {artefact.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => openIn(artefact, artefact.id)}
                    aria-label={`Open ${artefact.title} in the Library`}
                  >
                    Open <ExternalLink size={12} aria-hidden="true" />
                  </button>
                </div>
              ),
          },
        ]
      : [],
  );
}
