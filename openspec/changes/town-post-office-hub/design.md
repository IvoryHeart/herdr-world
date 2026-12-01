## Context

Today the post office is a red-brick house on the first street, left of the
town center. Its roof sign counts what Needs you lists ("? 2 questions",
"! 1 blocked", "✓ 3 to review", "✉ 1 to check"). Its yard holds one letter
per open question, and the mail trolley holds answers still on their way.
Pressing the sign, the house or a letter opens the Needs you tab (in the
place window since `town-place-windows`). It is not a second inbox. See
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
is today; the inside follows the University's pattern and the close-up art
rules. The concept below was drawn before the product was designed, so only
part of it is decided.

## Screens (concept art from a prototype with synthetic data)

The prototype's exterior is a stand-in. The real post office keeps today's
house and sign.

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

A press on the post office's sign or house opens it in Town, not in the place
window. The camera settles on the house, the front wall fades and the counter
shows. The rest of Town dims. Back, Escape and the location path step out one
level at a time. The sign, its counts, the yard letters and the trolley stay
as they are outside. Upper floors grow upward when they exist, never onto the
street.

### D2. The Agents window is Needs you, answered in place

The Agents window shows exactly the Needs you items the tab shows, in the
same order, from the hosts the Hosts filter admits. Each item is a letter
held by its agent, drawn with the shared close-up agent
(`town-closeup-agents`). Up to three agents queue at the window; the rest
fold into "+N more". The agent's name tag opens the letter. A letter uses the
tab's answer controls: quick replies or typed text for a question, Chat's
checked answer for a blocked agent, Mark reviewed for finished work, and the
same receipts, warnings and Dismiss. An answer goes through the existing
delivery and appears on the mail trolley (the Outbox) until confirmed; the
agent then walks out of the door. Nothing new is stored, and the Needs you
tab keeps working everywhere else.

### D3. Mail and Chats wait for the product decisions

The counter shows only the Agents window until Q1 to Q7 are decided. The
concept art keeps three windows, so the counter's layout leaves room for them.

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
| 0 | D1 and D2: in-place post office with the Agents window | Nothing new stored |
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
- `town-place-windows` still lists the post office as a place-window
  building. That row changes here, and the two changes archive in order.
- Phones: three windows side by side do not fit; on a phone the counter shows
  one window at a time with tabs (to design with phase 1).

## Sources

- `openspec/specs/world-surfaces/needs-you/spec.md`: Durable user asks, Needs
  you tab
- `openspec/specs/world-surfaces/town/notes.md`: Town's post office
- `openspec/changes/town-place-windows/`
- `server/src/integrations/vault.ts`, `shared/integrations.ts`,
  `server/src/notifications/web-push.ts`
- Style guide: "Town art at every zoom" (PR #1534); change `town-closeup-agents`
