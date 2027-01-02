/**
 * Privacy (#1936) in the one registry: the opt-in usage ping. The page reads
 * World's published status and changes the choice through World.
 */

import { ShieldCheck } from "lucide-react";
import { defineSettings } from "../registry";

defineSettings("privacy", [
  {
    kind: "panel",
    id: "system.privacy",
    category: "system",
    title: "Privacy",
    description:
      "What World sends: the opt-in daily “I'm running” note, off by default",
    words: [
      "telemetry",
      "usage ping",
      "analytics",
      "statistics",
      "what world sends",
      "data",
      "consent",
      "opt in",
      "opt out",
    ],
    icon: <ShieldCheck size={15} />,
    scope: "world",
    page: { load: () => import("./PrivacyPage") },
  },
]);
