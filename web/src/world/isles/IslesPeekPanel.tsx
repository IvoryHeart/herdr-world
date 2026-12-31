import type { ComponentProps } from "react";
import type { AgentDeskReads } from "../agentQuests";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { OfficeAgent } from "../officeProjectionTypes";
import { townPaneIdentity } from "../spatial/peek/townChat";
import { TownPeek } from "../spatial/peek/TownPeek";
import {
  peekDeskColor,
  sendPeekReply,
  type useAgentPeek,
} from "../spatial/peek/useAgentPeek";
import { townDeskMates } from "../spatial/press";
import { townQuietText } from "../spatial/quietWork";
import type { SpatialViewProps } from "../spatial/spatialView";
import type { TerminalColors } from "../terminalColor";
import type { useReviewedWork } from "../useReviewedWork";
import type { WorldObject } from "../worldObject";
import type { IslesAnchor } from "./IslesOverlay";
import { IslesPeekBin } from "./IslesPeekBin";
import type { useIslesPeek } from "./useIslesPeek";

/** The agent's peek beside it: Town's own, with the World view's actions. */
export function IslesPeekPanel({
  agent,
  anchor,
  where,
  data,
  peeks,
  source,
  office,
  colors,
  work,
  deskReads,
  quiet,
  now,
  onOpenInspectorView,
  toast,
  onMove,
  onChat,
  onNext,
  onClose,
}: {
  agent: OfficeAgent;
  anchor: IslesAnchor;
  where: string;
  data: ReturnType<typeof useAgentPeek>;
  peeks: ReturnType<typeof useIslesPeek>;
  source: WorldObject;
  office: HerdrOfficeProjection;
  colors: TerminalColors;
  work: ReturnType<typeof useReviewedWork>;
  deskReads: AgentDeskReads;
  quiet: ReadonlyMap<string, number>;
  now: number;
  onOpenInspectorView?: SpatialViewProps["onOpenInspectorView"];
  toast(kind: "ok" | "error", text: string): void;
  onMove: ComponentProps<typeof TownPeek>["onMove"];
  onChat(key: string): void;
  onNext(): void;
  onClose(): void;
}) {
  const { leaf } = data;
  return (
    <div className="town-view-shell isles-peek-layer">
      <TownPeek
        key={leaf ? townPaneIdentity(leaf) : agent.key}
        agent={agent}
        where={where}
        conversation={data.conversation}
        question={data.question}
        choices={data.choices}
        canReply={data.canReply}
        anchor={anchor}
        onProtectedPress={(at) =>
          peeks.press(agent.key, { ...at, avoid: anchor.avoid })
        }
        onAnswer={(key) =>
          void sendPeekReply(leaf, agent.displayLabel, key, false, toast)
        }
        deskColor={peekDeskColor(office, colors, agent.key)}
        review={data.report.review}
        onReviewed={() =>
          void data.report.markShown(work.mark, agent.displayLabel, toast)
        }
        onMove={onMove}
        actions={
          <IslesPeekBin
            leaf={leaf}
            label={agent.displayLabel}
            onDone={onClose}
          />
        }
        onChat={() => onChat(agent.key)}
        onTerminal={() => peeks.terminal(agent)}
        deskMates={townDeskMates(office, agent)}
        onMateTerminal={peeks.mateTerminal}
        leaf={leaf}
        artefacts={leaf && deskReads.artefacts.get(leaf.id)}
        onFiles={
          agent.viewOnly &&
          onOpenInspectorView &&
          source.nodeById.get(agent.nodeId)?.capabilities.files
            ? () => {
                onClose();
                onOpenInspectorView?.(agent.nodeId, "files", true);
              }
            : null
        }
        quiet={
          quiet.has(agent.key)
            ? townQuietText(quiet.get(agent.key)!, now)
            : null
        }
        onNext={onNext}
        onClose={onClose}
        onHold={peeks.hover.hold}
      />
    </div>
  );
}
