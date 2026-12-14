import {
  type ReactNode,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { shareTasksOf } from "../../../../shared/shareTasks";
import { worldRuntimeStore } from "../runtimeStore";
import type { ShareDriveTarget } from "./shareDriveModel";
import type { PublishedShares } from "./sharePending";

/**
 * What a view of a shared container's terminal needs to decide about its
 * input: whether this World's person may type, why not in words, and the
 * controls to show with it or in place of it.
 */
export type ShareDriveGate = {
  typing: boolean;
  reason: string;
  bar: ReactNode;
};

/** What the controls' code provides once loaded. */
export type Loaded = typeof import("./shareDriveLoaded");

const CHECKING: ShareDriveGate = {
  typing: false,
  reason: "Checking who drives this terminal…",
  bar: null,
};

const LOAD_FAILED: ShareDriveGate = {
  typing: false,
  reason:
    "The driving controls could not load. Reload the page to type in a shared container.",
  bar: null,
};

let loading: Promise<Loaded> | null = null;
let loaded: Loaded | null = null;

/** The controls' code, loaded once and only for a shared container. */
const loadShareDrive = () =>
  (loading ??= import("./shareDriveLoaded").then((code) => (loaded = code)));

/** A load that failed is tried again the next time a view needs it. */
const forgetFailedLoad = () => {
  loading = null;
};

type Code = { state: "loading" } | { state: "failed" } | Loaded;

/** The code once it is loaded; nothing is fetched until `wanted`. */
function useShareDriveCode(wanted: boolean, load: () => Promise<Loaded>): Code {
  const [code, setCode] = useState<Code>(() => loaded ?? { state: "loading" });
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    load().then(
      (code) => current && setCode(code),
      () => {
        forgetFailedLoad();
        if (current) setCode({ state: "failed" });
      },
    );
    return () => {
      current = false;
    };
  }, [wanted, load]);
  return code;
}

/**
 * Gives `children` the driving gate of one terminal, or null for a host that
 * is not a shared container, which is then never affected: nothing is
 * loaded, and the children render what they always did. While the controls
 * load, and when they cannot, the gate does not let a view type.
 */
export function ShareDriveGuard({
  target,
  children,
  source = worldRuntimeStore,
  load = loadShareDrive,
}: {
  target: ShareDriveTarget | null;
  children: (gate: ShareDriveGate | null) => ReactNode;
  /** Where World's publications arrive; tests give their own. */
  source?: PublishedShares;
  /** How the controls' code is fetched; tests give their own. */
  load?: () => Promise<Loaded>;
}) {
  const tasks = useSyncExternalStore(
    source.subscribe,
    () => source.get().shareTasks,
    () => source.get().shareTasks,
  );
  const drivers = useSyncExternalStore(
    source.subscribe,
    () => source.get().shareDrivers,
    () => source.get().shareDrivers,
  );
  const shares = useSyncExternalStore(
    source.subscribe,
    () => source.get().shares,
    () => source.get().shares,
  );
  const shared =
    target !== null && shareTasksOf(tasks, target.connectionId) !== undefined;
  const code = useShareDriveCode(shared, load);
  const { connectionId, terminal, agent } = target ?? {
    connectionId: "",
    terminal: "",
    agent: false,
  };
  const gate = useMemo((): ShareDriveGate | null => {
    if (!shared) return null;
    if (!("shareDriveFromReplica" in code))
      return code.state === "failed" ? LOAD_FAILED : CHECKING;
    const drive = code.shareDriveFromReplica(
      {
        ...(tasks ? { shareTasks: tasks } : {}),
        shareDrivers: drivers,
        ...(shares ? { shares } : {}),
      },
      { connectionId, terminal, agent },
    );
    return drive
      ? {
          typing: drive.typing,
          reason: drive.reason,
          bar: <code.ShareDriveBar drive={drive} />,
        }
      : null;
  }, [shared, code, tasks, drivers, shares, connectionId, terminal, agent]);
  return children(gate);
}
