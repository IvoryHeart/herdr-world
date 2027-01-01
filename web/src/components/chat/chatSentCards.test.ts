import { expect, test } from "bun:test";
import type { ShelvedArtefact } from "../../../../shared/agentArtefacts";
import type { WorldShare } from "../../../../shared/worldShares";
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
  const cards = chatSentCards(
    {
      artefacts: [
        artefact("report", "file_write"),
        artefact("sent", "native_send"),
        artefact("link", "publish_command"),
        artefact("undated", "native_send", null),
      ],
      generation: 3,
    },
    [],
  );
  expect(cards.map((card) => card.key)).toEqual(["made:sent"]);
  expect(cards[0]!.at).toBe("2026-01-02T03:04:05.000Z");
});

test("a send that is now a share (landed by the setting, or shared by the owner) shows only as that share (#1983)", () => {
  const sent = artefact("sent", "native_send");
  const share = (made_at: string) =>
    ({
      id: "share-0123456789abcdef0123",
      send: { artefact: "sent", made_at },
    }) as unknown as WorldShare;
  const made = { artefacts: [sent], generation: 3 };
  expect(chatSentCards(made, [share(sent.made_at!)])).toEqual([]);
  // A later send of the same file is its own card until it is shared.
  expect(
    chatSentCards(made, [share("2026-01-01T00:00:00.000Z")]).map(
      (card) => card.key,
    ),
  ).toEqual(["made:sent"]);
});
