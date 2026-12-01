## Why

Town's post office is a sign over Needs you. It counts what agents ask of the
user and opens the Needs you tab in a place window. Requested on 2026-11-30:
make the post office the one place where messages reach the user, and where
the user connects the accounts they come from. Three kinds come in:

- agents' messages (questions, blocked agents, work to review),
- the user's email,
- the user's chats from other services (Slack, WhatsApp, Telegram, Discord).

World has none of the second and third today. There is no channel model, no
inbound bridge, no routing and no account set-up beyond integrations' sources,
and the vault allows one secret name (`jira.token`). The product is not
designed yet, so this change is a proposal. It fixes what is already clear and
lists the decisions the rest needs.

## What Changes

- The post office opens in place in Town, like the University: its exterior
  stays as it is today, its front wall fades, and the counter inside is the
  first level. It no longer opens the place window.
- The counter's **Agents** window shows today's Needs you items as letters
  held by the agents that sent them. Each agent's name tag is the action, and
  a letter is answered in place with Needs you's own answer controls,
  receipts, delivery and Outbox. Nothing about asks, alerts or delivery
  changes.
- The **Mail** and **Chats** windows, and the **Accounts** and **Forwarding**
  floors above, are concept art only (screens in `screens/`). They wait for
  the decisions in design.md (Q1–Q7).
- The close-up art follows the style guide's "Town art at every zoom" section
  and the shared close-up agent from change `town-closeup-agents`.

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
- Supersedes the post office's row in active change `town-place-windows`
  (the post office opens in place instead of the place window).
- Phase 0 adds no stored data. Later phases need new stores and vault names,
  listed in design.md under Storage as needing approval.
