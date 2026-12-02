import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";
import type { WorldObject } from "../worldObject";
import { islesHardwareGl, retryIslesHardwareGl } from "./probe";
import "./isles.css";

/** What the view uses of a view feature's props (features/FeatureHosts.tsx). */
export type IslesViewProps = {
  world: WorldObject;
  aggregate?: WorldObject;
  onGoToTown?: () => void;
  /** The shell's view-neutral stage slot (FeatureHosts slot "stage"). */
  stage?: ReactNode;
};
type Props = IslesViewProps;
type Scene = ComponentType<Props & { onLost(): void }>;

/**
 * The World view's gate (world-view design D13, D15). Before three.js loads
 * it runs the hardware WebGL2 probe; without hardware acceleration it says
 * so and offers Town and Retry. It then loads the scene's chunk, with a
 * loading line meanwhile and Retry and Town if the chunk fails to load. A
 * context lost and not restored returns here, as an unavailable GPU.
 */
let loaded: Scene | null = null;
const loadScene = () =>
  import("./IslesView").then((module) => {
    loaded = module.default as Scene;
    return loaded;
  });

type State = "no-gpu" | "lost" | "loading" | "failed" | "ready";

export function IslesGate(props: Props) {
  // The view-neutral stage slot (the runtime setup offer and the Town
  // master), hosted as Town hosts it, whatever the gate shows (design D13).
  return (
    <div className="isles-view">
      {props.stage}
      <IslesGateState {...props} />
    </div>
  );
}

function IslesGateState(props: Props) {
  const [state, setState] = useState<State>(() =>
    !islesHardwareGl() ? "no-gpu" : loaded ? "ready" : "loading",
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (state !== "loading") return;
    let live = true;
    loadScene().then(
      () => live && setState("ready"),
      () => live && setState("failed"),
    );
    return () => {
      live = false;
    };
  }, [state, attempt]);
  const retry = useCallback(() => {
    if (!retryIslesHardwareGl()) {
      setState("no-gpu");
      setAttempt((n) => n + 1);
      return;
    }
    setState(loaded ? "ready" : "loading");
    setAttempt((n) => n + 1);
  }, []);
  const onLost = useCallback(() => setState("lost"), []);
  if (state === "ready" && loaded) {
    const View = loaded;
    return <View key={attempt} {...props} onLost={onLost} />;
  }
  if (state === "loading")
    return (
      <div className="world-view-loading" role="status">
        Loading the World view…
      </div>
    );
  const [title, body] =
    state === "failed"
      ? [
          "The World view could not load",
          "Its files did not arrive. Check the connection to World and try again.",
        ]
      : state === "lost"
        ? [
            "The World view stopped drawing",
            "The graphics card stopped answering and did not come back.",
          ]
        : [
            "The World view needs hardware graphics",
            "This browser has no hardware-accelerated WebGL2, or draws in software. Town shows the same World.",
          ];
  return (
    <div className="world-view-failure isles-gate" role="alert">
      <h2>{title}</h2>
      <p>{body}</p>
      <div className="isles-gate-actions">
        {props.onGoToTown ? (
          <button type="button" onClick={props.onGoToTown}>
            Open Town
          </button>
        ) : null}
        <button type="button" onClick={retry}>
          Retry
        </button>
      </div>
    </div>
  );
}
