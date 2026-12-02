## ADDED Requirements

### Requirement: Bin deadline without a measured route

When no browser has measured a bus route for the riders waiting, World SHALL
set the close deadline from a fixed default trip: the duration of Town's
one-stop route at the bus's speed. A route measured later SHALL apply to the
next trip only, so a published countdown never changes while agents wait.

#### Scenario: Only the World view is open

- **WHEN** an agent is put in the bin and no Town browser is open to measure a route
- **THEN** World publishes a deadline from the fixed default trip, and every view shows that countdown

#### Scenario: A Town browser measures later

- **WHEN** a Town browser measures a route while agents wait on the default trip
- **THEN** their countdown does not change, and the next trip uses the measured route
