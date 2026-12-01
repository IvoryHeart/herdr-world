## Why

Town's post office is a sign over Needs you. It counts what agents ask of the
user and opens the Needs you tab in a place window. Requested on 2026-11-30:
make the post office a place where messages reach the user, and where the
user connects the accounts they come from. Three kinds come in:

- agents' messages (questions, blocked agents, work to review),
- the user's email,
- the user's chats from other services (Slack, WhatsApp, Telegram, Discord).

World has none of the second and third today. There is no channel model, no
inbound bridge, no routing and no account set-up beyond integrations' sources,
and the vault allows one secret name (`jira.token`). The product is not
designed yet, so this change is a proposal. It fixes what is already clear and
lists the decisions the rest needs.

## What Changes

- The post office opens in place in Town, as the Town requirement *Places
  that open in place* (change `agent-university`) describes, with the counter
  as its first level. Its exterior stays as it is today. It no longer opens
  the place window.
- The counter's **Agents** window shows today's Needs you items as letters
  held by the agents that sent them, drawn as close-up characters. Each agent's name tag is the action, and
  a letter is answered in place with Needs you's own answer controls,
  receipts, delivery and Outbox. Nothing about asks, alerts or delivery
  changes.
- The **Mail** and **Chats** windows, and the **Accounts** and **Forwarding**
  floors above, are concept art only (screens in `screens/`). They wait for
  the decisions in design.md (Q1–Q7).
- The counter's art follows "Town art at every zoom" in
  `docs/design/style-guide.md`, and its agents are the close-up characters of
  change `town-closeup-agents`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: the post office opens in place and shows the Agents
  window.
- `world-surfaces/needs-you`: answering a letter at the post office is the
  same act as answering in the Needs you tab.

## Impact

- Design only in this change; no code.
- Changes the post office's part of `town-place-windows` and
  `town-phone-civic-buildings` (its building and its phone tap open it in
  place instead of the place window). Those requirements are modified in this
  change once both are synchronized into the current spec (design.md, Risks).
- Phase 0 adds no stored data. Later phases need new stores and vault names,
  listed in design.md under Storage as needing approval.
