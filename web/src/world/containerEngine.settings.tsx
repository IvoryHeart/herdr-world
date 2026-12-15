/**
 * World's "Container engine" setting (share-world D13): the engine that runs
 * a share's container. It shows World's published value (the replica) and
 * changes it through a World command (containerEngine.ts).
 */

import { Container, Users } from "lucide-react";
import {
  CONTAINER_ENGINE_IDS,
  CONTAINER_ENGINE_LABELS,
  parseContainerEngine,
} from "../../../shared/containerEngine";
import { defineSettings } from "../settings/registry";
import { containerEngineControl } from "./containerEngine";
import { parseSharing } from "../../../shared/sharingSetting";
import { sharingControl } from "./sharingSetting";

defineSettings("container-engine", [
  {
    kind: "setting",
    id: "world.sharing",
    category: "system",
    title: "Share containers with people",
    description:
      "Off until you turn it on. When on, World looks for Docker or Podman, and you can invite people to a container or accept their invitations in Integrations, Containers.",
    words: ["share", "sharing", "invite", "invitation", "people", "container"],
    icon: <Users size={15} />,
    scope: "world",
    subscribe: sharingControl.subscribe,
    control: {
      type: "choice",
      options: [
        { value: "off", label: "Off", words: ["off"] },
        { value: "on", label: "On", words: ["on"] },
      ],
      get: () => sharingControl.get(),
      set: (_host, value) => {
        const state = parseSharing(value);
        if (state) sharingControl.set(state);
      },
    },
  },
  {
    kind: "setting",
    id: "world.container-engine",
    category: "system",
    title: "Container engine",
    description:
      "The engine that runs a shared World's container. Integrations shows which engines this computer has.",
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
