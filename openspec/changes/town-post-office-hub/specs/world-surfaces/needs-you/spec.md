## ADDED Requirements

### Requirement: Answering at the post office counter

An item answered at Town's post office counter SHALL be the same Needs you
item, answered with the same controls, receipts, delivery, Outbox and alert
rules as in the Needs you tab. The post office SHALL NOT keep its own list,
counts or answers: it shows the items the tab shows, and an answer in either
place SHALL clear the item in both.

#### Scenario: One list, two places

- **WHEN** the user answers Designer's question in the Needs you tab while the post office is open
- **THEN** Designer's letter leaves the post office counter without a reload

#### Scenario: Blocked agent at the counter

- **WHEN** the user opens Reviewer's blocked letter at the counter
- **THEN** it offers Chat's checked answer and receipt, and the agent's
  Terminal when Chat cannot answer, as the Needs you tab does
