import { expect, test } from "bun:test";
import type { ShelvedArtefact } from "../../../../shared/agentArtefacts";
import { chatSentCards } from "./ChatMade";

const artefact = (
  id: string,
  evidence: string,
  madeAt: string | null = "2026-01-02T03:04:05.000Z",
) =>
  ({
    id,
    evidence,
    made_at: madeAt,
    title: `${id}.pdf`,
    kind: "report",
    where: { type: "file", path: `/synthetic/${id}.pdf` },
    made_by: {
      connection_id: "conn-a",
      pane_id: "p1",
      agent: "claude",
      session: "s-1",
    },
    gone_maker: null,
    gone_room: null,
  }) as unknown as ShelvedArtefact;

test("only a file a harness sent itself keeps a card among Chat's messages", () => {
  const cards = chatSentCards({
    artefacts: [
      artefact("report", "file_write"),
      artefact("sent", "native_send"),
      artefact("link", "publish_command"),
      artefact("undated", "native_send", null),
    ],
    generation: 3,
  });
  expect(cards.map((card) => card.key)).toEqual(["made:sent"]);
  expect(cards[0]!.at).toBe("2026-01-02T03:04:05.000Z");
});
