import type { ReactNode } from "react";
import {
  SourceFileLinkContext,
  sourceFilePathRule,
  type SourceFileLink,
} from "../sourceFileLinks";
import { store } from "../store";

/**
 * File links in an agent's words outside its Chat (Needs you questions and
 * reports, Library documents) open in World at exactly the path written and
 * its line (#1981). A relative path opens only from the folder published with
 * the text. `open` shows the file in the viewer beside an agent's window; false
 * means no window can.
 */
export function AgentFileLinks({
  open,
  children,
}: {
  open(file: SourceFileLink): boolean;
  children: ReactNode;
}) {
  const follow = (href: string, folder?: string) => {
    const rule = sourceFilePathRule(href, folder);
    if (!rule) return;
    const reason =
      rule.kind === "refused"
        ? rule.reason
        : open(rule.link)
          ? null
          : "No agent window that can show files is open for this.";
    if (reason)
      store.notify({
        kind: "error",
        message: "World can't open this path",
        detail: reason,
      });
  };
  return (
    <SourceFileLinkContext.Provider value={follow}>
      {children}
    </SourceFileLinkContext.Provider>
  );
}
