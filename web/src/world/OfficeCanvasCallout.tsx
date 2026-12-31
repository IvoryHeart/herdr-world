import type { OfficeCallout } from "./officeSelection";
import { useHoverPlacement } from "./hoverPlacement";

/**
 * A hover callout over a point on a World canvas. Its CSS hangs it above the
 * point; the shared rule (hoverPlacement.ts, #2005) flips it to the side with
 * the most room and keeps it inside the visible area.
 */
export function OfficeCanvasCallout({
  callout,
  left,
  top,
  persistent = false,
}: {
  callout: OfficeCallout | null;
  left: number;
  top: number;
  persistent?: boolean;
}) {
  const placed = useHoverPlacement<HTMLDivElement>({
    shown: callout !== null,
    anchor: () => ({ left, right: left, top, bottom: top }),
    key: `${left},${top},${callout?.title ?? ""},${callout?.detail ?? ""}`,
  });
  if (!callout) return null;
  return (
    <div
      ref={placed.ref}
      className={`world-canvas-callout${persistent ? " world-canvas-callout-persistent" : ""}`}
      data-kind={callout.kind}
      data-status={callout.status ?? undefined}
      style={{ left, top }}
      role={persistent ? "status" : "tooltip"}
      aria-live={persistent ? "polite" : undefined}
    >
      <strong>{callout.title}</strong>
      {callout.summary ? (
        <span className="world-canvas-callout-summary">{callout.summary}</span>
      ) : null}
      <span>{callout.detail}</span>
    </div>
  );
}
