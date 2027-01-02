## ADDED Requirements

### Requirement: Optional cookie-free public site counts

The public site SHALL support build-time opt-in page and referrer counts plus
install-copy and release/download click events. Counting SHALL use no cookies,
browser storage, personal data, visitor identifiers or cross-site tracking, and
SHALL honour Do Not Track. World itself SHALL remain analytics-free.

#### Scenario: Build without analytics configuration

- **WHEN** the public site builds without an analytics site code
- **THEN** every page has no analytics script or counting endpoint
- **AND** the site explains that analytics is disabled

#### Scenario: Configured site

- **WHEN** the public site builds with a valid analytics site code
- **THEN** each page includes one small same-origin counting script
- **AND** it counts a fixed page path and referring host, without query strings,
  fragments, referrer paths, session identifiers or browser storage
- **AND** install-copy and release/download clicks are counted as fixed events
- **AND** the site publishes what is counted and that nothing identifies a visitor
- **AND** existing CSP restrictions and asset limits remain enforced

#### Scenario: Do Not Track or unavailable counter

- **WHEN** Do Not Track is enabled or the counter is blocked or unavailable
- **THEN** Do Not Track prevents all counting requests
- **AND** navigation, downloads and copying commands remain usable

#### Scenario: Invalid analytics configuration

- **WHEN** a nonempty analytics code is not a valid hosted site identifier
- **THEN** the build fails without embedding an arbitrary endpoint or markup
