## Context

Today the post office is a red-brick house on the first street, left of the
town center. Its roof sign counts what Needs you lists ("? 2 questions",
"! 1 blocked", "✓ 3 to review", "✉ 1 to check"). Its yard holds one letter
per open question, and the mail trolley holds answers still on their way.
Pressing the sign or the house opens the Needs you tab (in the place window
since `town-place-windows`); a letter opens a card with **Answer in Needs
you**, and the trolley opens the Outbox. It is not a second inbox. See
`openspec/specs/world-surfaces/town/notes.md` ("Town's post office").

What World has for messages today:

| Flow | Where it lives | Notes |
| --- | --- | --- |
| Agent asks the user | World ledger asks (`herdr-world ask`) | Alert through the asking pane's Herdr; `not_delivered` when no client saw it |
| User answers | `world.ask.answer`, then a queued delivery to the exact pane | Outbox shows unconfirmed answers |
| Blocked and finished agents | Needs you items from status | Answered through Chat's checked answer |
| Results | `herdr-world result` in the ledger | |
| Phone alerts | Web Push, preferences "completed" and "blocked" only | |
| Agent to agent | Raw `herdr agent prompt` relays | No address, record or receipt |
| Email, Slack, WhatsApp, Telegram, Discord | Nothing | No channel model, no inbound bridge, no routing |

Integrations has kinds runtime, source, harness and IDE, with sources GitHub,
Jira and weather. The vault allows one secret name, `jira.token`. The Needs
you spec forbids replacing an ask's alert with other notification paths, so
any external channel can only carry a copy.

Requested on 2026-11-30: the post office becomes where three kinds of
message reach the user (agents' messages, the user's email, the user's
chats), and where the user connects those accounts. Its exterior stays as it
is today; it opens in place under the Town requirement *Places that open in
place* (change `agent-university`), and its inside follows "Town art at every
zoom" in `docs/design/style-guide.md`. The concept below was drawn before the
product was designed, so only part of it is decided.

## Screens (concept art from a prototype with synthetic data)

The prototype's exterior is a stand-in. The real post office keeps today's
house and sign. The screens also predate the close-up direction: their agents
and counter are Town art enlarged, which the style guide rules out. The built
counter is drawn for the close-up and its agents are close-up characters
(D4).

| Screen | Shows |
| --- | --- |
| `screens/1-counter.webp` | The counter: three windows, Agents, Mail and Chats, each with its unread count; senders as name-tag buttons below |
| `screens/2-agent-letter.webp` | An agent's question answered in place with its choices or typed text |
| `screens/3-mail.webp` | Concept: an email read and replied to from the account it reached |
| `screens/4-chat.webp` | Concept: a chat thread with a reply box and "Open in" its app |
| `screens/5-upstairs.webp` | Concept: the building grown upward with Accounts and Forwarding |
| `screens/6-accounts-forwarding.webp` | Concept: account machines per window and forwarding rules on tubes |
| `screens/7-account-setup.webp` | Concept: connecting an app, with secrets kept in World's vault |

## Decisions

### D1. Opens in place, exterior unchanged

A press on the post office's sign or house opens it in place, not in the
place window. Its levels, dimming, way out and keyboard controls are those of
the Town requirement *Places that open in place*; this design says only what
its levels hold. The counter is the first level. Phase 0 has no second level;
the Accounts and Forwarding floors would be it in later phases, since
configuration sits on a place's second level. The sign, its counts, the yard
letters and the trolley stay as they are outside and open what they open
today.

### D2. The Agents window is Needs you, answered in place

The Agents window shows exactly the Needs you items the tab shows, in the
same order. Each item is a letter held by its agent, drawn as its close-up
character in the "hold a letter" pose (`town-closeup-agents`). Up to three
agents queue at the window; the rest fold into "+N more", which shows them a
bounded page at a time as the tab does. The agent's name tag opens the
letter. A letter uses the tab's answer controls: quick replies or typed text
for a question, Chat's checked answer for a blocked agent, Mark reviewed for
finished work, and the same receipts, warnings and Dismiss. An answer to a
question goes through the existing delivery and rides the mail trolley (the
Outbox) until the service confirms it; a blocked agent's answer shows Chat's
receipt. An agent walks out of the door when its item leaves Needs you.
Nothing new is stored, and the Needs you tab keeps working everywhere else.

### D3. Mail and Chats wait for the product decisions

The counter shows only the Agents window until Q1 to Q7 are decided. The
concept art keeps three windows, so the counter's layout leaves room for them.

### D4. Close-up art

The exterior keeps today's Town art. The counter, seen only up close, is drawn
for the close-up at four art pixels per Town pixel, never enlarged from the
exterior; the post office's own design may draw the scene larger. Names,
counts and actions are text labels and buttons over the art, and an agent's
state is told by its name tag's text, never by its pose alone.

## Open questions

Each has options and a suggestion. They decide phases 1 to 3.

1. **Inbox or triage desk.**
   - (a) Full inbox: read and reply in World.
   - (b) Triage desk: World shows what is new and opens the real app to reply.
   - (c) Triage first, inbox for one channel later.

   Suggestion: (c). It avoids rebuilding mail clients and keeps World
   local-first.
2. **Agents and the user's messages.**
   - (a) World only shows them.
   - (b) An agent may draft a reply the user sends.
   - (c) An agent may turn a message into a task.

   Suggestion: (a) first, then (c) with an explicit press per message.
   Agents never read mail by default.
3. **First channels.** Candidates are Gmail or IMAP email, Slack, Telegram,
   Discord and WhatsApp. Suggestion: IMAP email and Telegram first. Both have
   documented local APIs and need one secret each. Slack second. WhatsApp
   last (Q6).
4. **Answering from an external app.**
   - (a) Copies only: an agent's question forwarded to Telegram shows there,
     but the answer happens in World.
   - (b) A reply in Telegram or Slack answers the question. This needs a
     verified identity on that app, an owner-only check like Needs you's, and
     a path that records the answer as `world.ask.answer` from a verified
     sender.

   Suggestion: (a) first, (b) after an identity design.
5. **Store or read live.**
   - (a) Read live from each service on open; World stores only accounts and
     read marks.
   - (b) Keep a local copy for search and offline.

   Suggestion: (a). Storing message bodies needs a storage and privacy
   design and approval.
6. **WhatsApp route.**
   - (a) The WhatsApp Business API, which needs a business account.
   - (b) A linked-device bridge, which is unofficial and fragile.
   - (c) Leave WhatsApp out.

   Suggestion: (c) until the first channels prove the model.
7. **Mail between agents.** Should agents get addresses, recorded messages and
   receipts (replacing raw relays), and should the post office show them?
   Suggestion: a separate change. It is a runtime and ledger design, not a
   post office screen.

## Phased plan

| Phase | Ships | Needs |
| --- | --- | --- |
| 0 | D1, D2 and D4: in-place post office with the Agents window | Nothing new stored |
| 1 | Accounts floor and one email and one chat channel as a triage desk (Q1, Q3, Q5) | Channel accounts store and vault names (approval) |
| 2 | Forwarding rules: copies of agent asks to a phone app, with delays and Focus hold (Q4a) | Rules store (approval); Web Push preferences widened |
| 3 | Answers from external apps (Q4b), agents acting on messages (Q2) | Identity verification design |

## Storage

Phase 0 adds none. Later phases would need, each needing approval and an
entry in `server/src/storage/catalog.ts`:

- a channel account record (kind, label, account address, status, last read),
  with no message bodies under Q5 (a);
- forwarding rules (letter kind, channel, delay, Focus behaviour);
- new vault names per channel, for example an IMAP password and a Telegram bot
  token.

## Security

- Secrets go only in World's vault; the browser sees names and set or unset.
- External channels carry copies. An ask's own alert path is unchanged, as
  the Needs you spec requires.
- No answer from outside World counts until Q4 (b) has a verified identity
  design.
- Message content never leaves the host except to the service it came from.

## Risks

- Scope: three message kinds can turn the post office into a mail client.
  The triage desk keeps it small.
- `town-place-windows` (scenarios "Press the post office building" and
  "Same frame for every place", and its Needs you window clause) and
  `town-phone-civic-buildings` (scenario "Tap a civic building on a phone")
  still open the post office in the place window. Both are built and wait to
  be synchronized; once they are in the current spec, this change adds
  MODIFIED deltas that take the post office out of the place window (tasks
  2.1). It cannot modify them before, because a MODIFIED delta names a
  requirement in the current spec.
- Phones: three windows side by side do not fit; on a phone the counter shows
  one window at a time with tabs (to design with phase 1).

## Sources

- `openspec/specs/world-surfaces/needs-you/spec.md`: Durable user asks, Needs
  you tab
- `openspec/specs/world-surfaces/town/notes.md`: Town's post office
- `openspec/changes/archive/2026-12-01-town-place-windows/`
- `server/src/integrations/vault.ts`, `shared/integrations.ts`,
  `server/src/notifications/web-push.ts`
- `docs/design/style-guide.md`: "Town art at every zoom"
- `openspec/changes/agent-university/`: Places that open in place
- `openspec/changes/archive/2026-12-04-town-closeup-agents/`: close-up characters
- `openspec/changes/archive/2026-12-01-town-phone-civic-buildings/`
