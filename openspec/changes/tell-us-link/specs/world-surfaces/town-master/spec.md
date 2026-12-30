## ADDED Requirements

### Requirement: Tell us you use World

World's help and the Town Master's **What's new** SHALL show a small **Tell us
you use World** link that opens the project's Show and tell discussions in a
new tab. The link SHALL send no data and SHALL NOT block or delay anything.
It SHALL show until the user dismisses it; dismissal is a preference of this
browser, SHALL hide every copy of the link at once and SHALL last across
visits.

#### Scenario: Asking without getting in the way

- **WHEN** the user opens help or the greeting's What's new on a browser that
  has not dismissed the link
- **THEN** the link is shown and opens the discussions in a new tab
- **AND** no request leaves World because the link is shown

#### Scenario: Dismissed once

- **WHEN** the user dismisses the link in help or the greeting
- **THEN** it disappears from both and stays hidden on later visits in this
  browser
