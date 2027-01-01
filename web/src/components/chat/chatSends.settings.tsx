/**
 * "Files your agents send" (#1983) in the one registry. The page reads
 * World's stored choice and changes it through World.
 */

import { FileInput } from "lucide-react";
import { defineSettings } from "../../settings/registry";

defineSettings("chat-sends", [
  {
    kind: "panel",
    id: "agents.chat-sends",
    category: "agents",
    title: "Files your agents send",
    description:
      "Show a file a verified agent sends in Chat right away, or wait for Share to Chat",
    words: [
      "share",
      "share to chat",
      "send",
      "sent",
      "files",
      "attachments",
      "markdown",
      "preview",
      "chat",
    ],
    icon: <FileInput size={15} />,
    scope: "world",
    page: { load: () => import("./ChatSendsPage") },
  },
]);
