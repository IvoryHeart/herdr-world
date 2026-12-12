import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";
import {
  checkServedBuild,
  currentBuildFreshness,
  isStaleBuild,
} from "../../buildFreshness";
import type { WorldObject } from "../worldObject";
import { useIslesCalm } from "./islesCalm";
import { islesHardwareGl, retryIslesHardwareGl } from "./probe";
import { inDefaultOpening } from "../defaultOpening";
import type { SpatialViewProps } from "../spatial/spatialView";
import "./isles.css";
import "./islesBadges.css";

/** What the view uses of a view feature's props (features/FeatureHosts.tsx). */
export type IslesViewProps = Partial<SpatialViewProps> & {
  world: WorldObject;
  aggregate?: WorldObject;
  /** Town instead; `replace` takes the World view's address out of history. */
  onGoToTown?: (replace?: boolean) => void;
  /** The shell's view-neutral stage slot (FeatureHosts slot "stage"). */
  stage?: ReactNode;
};
type Props = IslesViewProps;
type Scene = ComponentType<Props & { onLost(early: boolean): void }>;

/**
 * The World view's gate (world-view design D13, D15). Before three.js loads
 * it runs the hardware WebGL2 probe; without hardware acceleration it says
 * so and offers Town and Retry. It then loads the scene's chunk, with a
 * loading line meanwhile. If the chunk fails because World was updated
 * while this page was open (its old files are gone), it says so and offers
 * a reload; otherwise Town and Retry. A context that cannot be made, or is
 * lost and not restored, returns here as an unavailable GPU.
 *
 * Opened by default (the root, not `/world`), the view never shows these:
 * without hardware graphics, a context lost before the first frame, or a
 * chunk that does not arrive, the page opens Town in its place, its address
 * replaced (world-view D13). Only someone who asked for the World view by
 * name sees why it cannot draw. An update falls back without a word here:
 * the shell's own notice offers the reload (components/StaleBuildToast.tsx).
 * The root's address becomes `/world` once the view draws, so reloading that
 * tab opens the World view by name: a later failure there shows its card,
 * not Town. The installed app starts at `/` and keeps the default opening.
 */
let loaded: Scene | null = null;

/** Whether World now serves another build than this page loaded. */
async function worldUpdated() {
  await checkServedBuild();
  return isStaleBuild(currentBuildFreshness());
}

const defaultSeams = {
  load: () => import("./IslesView").then((module) => module.default as Scene),
  updated: worldUpdated,
  reload: () => window.location.reload(),
};
let seams = defaultSeams;

/** @internal Test seams: the scene's import, the build check and reload. */
export function setIslesGateSeams(next: Partial<typeof defaultSeams> | null) {
  seams = next ? { ...defaultSeams, ...next } : defaultSeams;
  loaded = null;
}

const loadScene = () =>
  seams.load().then((scene) => {
    loaded = scene;
    return scene;
  });

type State = "no-gpu" | "lost" | "loading" | "failed" | "updated" | "ready";

export function IslesGate(props: Props) {
  // The view-neutral stage slot (the runtime setup offer and the Town
  // master), hosted as Town hosts it, whatever the gate shows (design D13).
  const calm = useIslesCalm();
  return (
    <div className="isles-view" data-calm={calm ? "true" : undefined}>
      {props.stage}
      <IslesGateState {...props} />
    </div>
  );
}

function IslesGateState(props: Props) {
  const [state, setState] = useState<State>(() =>
    !islesHardwareGl() ? "no-gpu" : loaded ? "ready" : "loading",
  );
  const byDefault = inDefaultOpening("world");
  const [early, setEarly] = useState(false);
  const fallBack =
    byDefault &&
    (state === "no-gpu" ||
      state === "failed" ||
      state === "updated" ||
      (state === "lost" && early));
  const goToTown = props.onGoToTown;
  useEffect(() => {
    if (fallBack) goToTown?.(true);
  }, [fallBack, goToTown]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (state !== "loading") return;
    let live = true;
    loadScene().then(
      () => live && setState("ready"),
      async () => {
        const updated = await seams.updated().catch(() => false);
        if (live) setState(updated ? "updated" : "failed");
      },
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
  const onLost = useCallback((before: boolean) => {
    setEarly(before);
    setState("lost");
  }, []);
  if (state === "ready" && loaded) {
    const View = loaded;
    return <View key={attempt} {...props} onLost={onLost} />;
  }
  if (state === "loading" || (fallBack && goToTown))
    return (
      <div className="world-view-loading" role="status">
        Loading the World view…
      </div>
    );
  if (state === "updated")
    return (
      <div className="world-view-failure isles-gate" role="alert">
        <h2>World was updated</h2>
        <p>
          This page still has the previous version, whose World view files are
          gone. Reload to get the new version.
        </p>
        <div className="isles-gate-actions">
          {props.onGoToTown ? (
            <button type="button" onClick={() => props.onGoToTown?.()}>
              Open Town
            </button>
          ) : null}
          <button type="button" onClick={() => seams.reload()}>
            Reload
          </button>
        </div>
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
          <button type="button" onClick={() => props.onGoToTown?.()}>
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
