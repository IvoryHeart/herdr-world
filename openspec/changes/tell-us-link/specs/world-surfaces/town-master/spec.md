## ADDED Requirements

### Requirement: Tell us you use World

World's help and the Town Master's **What's new** SHALL show a small **Using
World? Tell us** line whose links open the community Discord first and the
project's Show and tell discussions second, each in a new tab. The line SHALL
send no data and SHALL NOT block or delay anything. It SHALL show until the
user dismisses it; dismissal is a preference of this browser, SHALL hide every
copy of the line at once and SHALL last across visits.

#### Scenario: Asking without getting in the way

- **WHEN** the user opens help or the greeting's What's new on a browser that
  has not dismissed the line
- **THEN** the line is shown, atop help's What's new and at the foot of its
  other tabs, and its first link opens the Discord and its second the
  discussions, each in a new tab without opener or referrer
- **AND** no request leaves World because the line is shown

#### Scenario: Dismissed once

- **WHEN** the user dismisses the line in help or the greeting
- **THEN** it disappears from both and stays hidden on later visits in this
  browser
- **AND** the Menu's help and community group still offers Tell us on Discord
  and Tell us in Discussions
