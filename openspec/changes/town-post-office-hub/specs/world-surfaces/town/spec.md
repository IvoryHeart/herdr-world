## ADDED Requirements

### Requirement: Town post office opens in place

Town's post office SHALL keep its exterior, sign, yard letters and mail
trolley, and SHALL open in place, as Places that open in place requires, with
its counter as its first level. The counter's Agents window SHALL show the
Needs you items as letters held by their agents, and each agent's name tag
SHALL open its letter.

#### Scenario: Post office acceptance rules

- **WHEN** the user presses the post office's sign or house
- **THEN** the post office SHALL open in place at its counter.

  The Agents window SHALL show the same items as the Needs you tab, in the
  tab's order: up to three agents queue holding letters, and the rest fold
  into "+N more", which shows them a bounded page at a time as the tab does.
  Each agent SHALL be drawn as its close-up character holding a letter, and
  the counter's art SHALL be drawn for the close-up, never enlarged from the
  exterior. Each name tag SHALL be a button naming the agent and the item's
  kind and age. An agent SHALL leave the counter when its item leaves Needs
  you. The yard letters and the trolley SHALL open what they open today.

#### Scenario: Answer a question at the counter

- **WHEN** Builder has asked "Merge #412 now, or wait for Reviewer?" and the
  user presses Builder's name tag and then "Merge now"
- **THEN** the answer is sent through Needs you's delivery, Builder walks
  out of the door as the question leaves Needs you, and the mail trolley
  carries the answer until the service confirms its delivery

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and the user answers an agent at the counter
- **THEN** the agent leaves the counter without walking

#### Scenario: Phone

- **WHEN** the post office is open on a phone
- **THEN** the counter fills the width and a letter opens as a sheet with the counter above it
