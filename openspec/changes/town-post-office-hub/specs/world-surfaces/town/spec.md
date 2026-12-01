## ADDED Requirements

### Requirement: Town post office opens in place

Town's post office SHALL keep its exterior, sign, yard letters and mail
trolley, and SHALL open in place in Town rather than in the place window: a
press on its sign or house SHALL fade its front wall to show the counter. The
counter's Agents window SHALL show the Needs you items as letters held by
their agents, and each agent's name tag SHALL open its letter.

#### Scenario: Post office acceptance rules

- **WHEN** the user presses the post office's sign or house
- **THEN** Town's camera SHALL settle on the house and its front wall SHALL
  fade to show the counter while the rest of Town dims; Back, Escape and the
  location path SHALL step out one level at a time.

  The Agents window SHALL list the same items as the Needs you tab, in its
  order and from the hosts the Hosts filter admits: up to three agents queue
  holding letters and the rest fold into "+N more", which lists them. Each
  name tag SHALL be a button naming the agent and the item's kind and age.
  Agents up close SHALL use the shared close-up agent. Any upper floor SHALL
  grow upward, never onto the street. Every action SHALL have a focusable
  control with an accessible name.

#### Scenario: Answer a question at the counter

- **WHEN** Builder has asked "Merge #412 now, or wait for Reviewer?" and the
  user presses Builder's name tag and then "Merge now"
- **THEN** the answer is sent through Needs you's delivery, the mail trolley
  shows it until delivery is confirmed, Builder walks out of the door, and the
  Needs you tab no longer lists the question

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and the user opens the post office
- **THEN** the front wall is gone at once and an answered agent leaves without walking

#### Scenario: Phone

- **WHEN** the post office is open on a phone
- **THEN** the counter fills the width and a letter opens as a sheet with the counter above it
