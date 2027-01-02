import { useEffect, useState } from "react";
import { bridge } from "../api";
import { clock } from "../clock";
import { Screen } from "./DeskScreen";

/** A published screen resource. No terminal keys, size or Chat are offered. */
export function RuntimeScreen({
  connectionId,
  generation,
  screen,
  active,
}: {
  connectionId: string;
  generation: number;
  screen: { pane: string; occupant: string };
  active: boolean;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const { pane, occupant } = screen;
  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    setText("");
    setError(undefined);
    if (!active) return;
    const read = async () => {
      try {
        const result = await bridge.call("world.runtime.screen", {
          connection_id: connectionId,
          generation,
          pane,
          occupant,
        });
        if (!current) return;
        setText(typeof result?.text === "string" ? result.text : "");
        timer = clock.setTimeout(() => void read(), 2000);
      } catch (error) {
        if (current) {
          setText("");
          setError(
            error instanceof Error ? error.message : "Screen is unavailable",
          );
        }
      }
    };
    void read();
    return () => {
      current = false;
      clock.clearTimeout(timer);
    };
  }, [connectionId, generation, pane, occupant, active]);
  return (
    <section aria-label="Runtime screen">
      <p>Watching only</p>
      {error ? (
        <p role="status">{error}</p>
      ) : (
        <Screen
          lines={text ? text.split("\n") : []}
          fallback="Reading screen…"
        />
      )}
    </section>
  );
}
