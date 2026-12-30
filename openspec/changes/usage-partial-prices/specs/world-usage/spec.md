## ADDED Requirements

### Requirement: Partly priced usage totals

An aggregate usage total SHALL estimate the cost of its priced rows and SHALL count its unpriced rows. Its estimate SHALL be null only when none of its rows is priced. Every view and the CLI SHALL show a partly priced estimate together with a note that some models are unpriced, and SHALL never present it as the whole cost.

#### Scenario: One model unpriced
- **WHEN** a host's usage today has rows of priced models and a row of a model with no price
- **THEN** the unpriced row's estimate is null, the host's and the city's estimates are the priced rows' sum with `unpriced_records` counting the unpriced row
- **AND** Town, the Board and `herdr-world usage` show the same dollars with "some models unpriced"

#### Scenario: Nothing priced
- **WHEN** none of a total's rows has a price
- **THEN** its estimate is null and every view says why, never $0

#### Scenario: Detail clipped for transport
- **WHEN** the usage read clips detail rows to fit its transport limit
- **THEN** the city, host, room and pane totals still come from the summary computed before clipping, and the analytics total for that scope, and so `herdr-world usage`, agree with Town's boards
