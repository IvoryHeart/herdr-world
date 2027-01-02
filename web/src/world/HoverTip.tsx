import type { HTMLAttributes, ReactNode } from "react";
import { useHoverPlacement } from "./hoverPlacement";

/**
 * A tooltip its CSS hangs beside its parent and shows on hover, focus or a
 * tap (`shown`), kept fully on screen by the shared placement rule
 * (hoverPlacement.ts, #2005).
 */
export function HoverTip({
  shown = false,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  shown?: boolean;
  children?: ReactNode;
}) {
  const placed = useHoverPlacement<HTMLSpanElement>({ shown, hover: true });
  return (
    <span {...props} ref={placed.ref}>
      {children}
    </span>
  );
}
