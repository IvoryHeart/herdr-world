import { MarkdownPreview } from "./markdown";
import { useState, type ReactNode } from "react";
import type {
  AssistantMessage,
  AssistantSource,
} from "../../../shared/assistant";
import {
  SourceFileLinkContext,
  sourceFilePathRule,
  type SourceFileLink,
} from "../sourceFileLinks";

/** A reply's observed sources own its links; never infer a host from current focus. */
function RangerSourceFiles({
  sources,
  onOpen,
  children,
}: {
  sources: readonly AssistantSource[];
  onOpen: (source: AssistantSource, file: SourceFileLink) => void;
  children: ReactNode;
}) {
  const [pending, setPending] = useState<SourceFileLink | null>(null);
  const origins = [
    ...new Map(
      sources.map((source) => [
        JSON.stringify([
          source.connection_id,
          source.runtime_generation,
          source.workspace_id,
          source.pane_id,
        ]),
        source,
      ]),
    ).values(),
  ];
  // A source names a workspace, not a folder the agent published, so only a
  // full path opens; a relative one stays plain text (#1981).
  const open = (href: string) => {
    const rule = sourceFilePathRule(href);
    if (rule?.kind !== "open") return;
    const file = rule.link;
    if (origins.length === 1) onOpen(origins[0]!, file);
    else setPending(file);
  };
  return (
    <SourceFileLinkContext.Provider value={open}>
      {children}
      {pending ? (
        <div role="alert" className="assistant-hint">
          {origins.length
            ? "Choose the source for this file:"
            : "Ranger did not attach a file source. Ask Ranger to read the workspace again."}
          <span>{pending.path}</span>
          {origins.map((source) => (
            <button
              type="button"
              key={source.id}
              onClick={() => {
                onOpen(source, pending);
                setPending(null);
              }}
            >
              {source.title} · {source.connection_id}
            </button>
          ))}
        </div>
      ) : null}
    </SourceFileLinkContext.Provider>
  );
}

export function RangerAnswer({
  message,
  onOpen,
}: {
  message: Pick<AssistantMessage, "text" | "sources">;
  onOpen: (source: AssistantSource, file: SourceFileLink) => void;
}) {
  return (
    <RangerSourceFiles sources={message.sources} onOpen={onOpen}>
      <MarkdownPreview
        agentText
        text={message.text}
        className="assistant-markdown"
        breaks
        imageUrlResolver={() => null}
      />
    </RangerSourceFiles>
  );
}
