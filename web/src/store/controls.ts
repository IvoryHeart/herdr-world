import { installUiSettings } from "./uiSettings";
import { bridge } from "../api";
import {
  refreshBridgeStatus,
  installCatalogueRefresh,
  sharedAcquisitionEnabled,
} from "./catalogue";
import { startReplicaProjection } from "./refresh";
import type { BridgeControlMsg } from "../bridgeControl";
import { store, state } from "../store";

export function handleStoreControl(control: BridgeControlMsg): void {
  if (control.type === "pause_connection") {
    store.pauseConnection(
      control.reason ??
        "Another Herdr World client paused this connection. Resume when you want this browser to sync again.",
    );
  } else if (
    sharedAcquisitionEnabled() &&
    !state.connectionPaused &&
    control.type === "world_connections_changed"
  ) {
    if (Number.isSafeInteger(control.revision) && control.revision! >= 0)
      void refreshBridgeStatus();
  }
}

export function installStoreControls(): void {
  bridge.onControl(handleStoreControl);
  startReplicaProjection();
  installCatalogueRefresh();
  installUiSettings();
}
