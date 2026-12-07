/**
 * World's "Container engine" setting (share-world D13): the engine that runs
 * a share's container. It shows World's published value (the replica) and
 * changes it through a World command (containerEngine.ts).
 */

import { Container } from "lucide-react";
import {
  CONTAINER_ENGINE_IDS,
  CONTAINER_ENGINE_LABELS,
  parseContainerEngine,
} from "../../../shared/containerEngine";
import { defineSettings } from "../settings/registry";
import { containerEngineControl } from "./containerEngine";

defineSettings("container-engine", [
  {
    kind: "setting",
    id: "world.container-engine",
    category: "system",
    title: "Container engine",
    description:
      "The engine that runs a shared World's container. Integrations shows which engines this computer has",
    words: ["docker", "podman", "container", "share", "sandbox", "engine"],
    icon: <Container size={15} />,
    scope: "world",
    subscribe: containerEngineControl.subscribe,
    control: {
      type: "choice",
      options: CONTAINER_ENGINE_IDS.map((id) => ({
        value: id,
        label: CONTAINER_ENGINE_LABELS[id],
        words: [id],
      })),
      // World's published choice; empty until one is made.
      get: () => containerEngineControl.get() ?? "",
      set: (_host, value) => {
        // The control keeps showing the published value until World
        // publishes the change; a failure is reported.
        const engine = parseContainerEngine(value);
        if (engine) containerEngineControl.set(engine);
      },
    },
  },
]);
