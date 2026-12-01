## MODIFIED Requirements

### Requirement: Town economy and pull-request projections

Town SHALL show today's numeric usage and estimated cost at city, host, room
and desk scope from the shared usage response and UTC windows.

#### Scenario: Town economy and pull-request projections acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Stale readings
  SHALL be left out of fresh totals; partial coverage, missing hosts and pricing
  limits SHALL remain explicit. Unattributed usage already included in the city
  total SHALL NOT be added a second time or guessed onto a room. Boards SHALL
  offer a short caveat line with the full explanations available on hover or focus.
  The warehouse on the harbour shore (world-shipyard) SHALL project the user's
  open pull requests from Sources in World's pull request bays and open in
  place to them (Warehouse inside); it SHALL NOT own another source poll,
  bay, readiness rule or merge authority. Closed/unconfigured/error Sources SHALL
  remain distinguishable from an empty successful result.

#### Scenario: A merged pull request leaves the warehouse

- **WHEN** a subsequent admitted Sources observation reports a displayed PR merged
- **THEN** its crate leaves the open yard and its card and merge history use the
  same source identity, without treating an absent or failed observation as a merge

## ADDED Requirements

### Requirement: Warehouse inside

The warehouse SHALL keep today's outside art and closed state, its crates and
sign SHALL show World's pull request bays, and it SHALL open in place, as
*Places that open in place* requires, from its building, sign, a yard crate or
its pile. Its first level, the loading floor, SHALL show the user's open pull
requests in bays with readable lists, a filter board and the card docked open;
its second level SHALL be the aisles. Its inside SHALL be close-up art, never enlarged
Town art.

#### Scenario: Warehouse inside acceptance rules

- **WHEN** the user opens the warehouse while GitHub is connected
- **THEN** no agents SHALL stand in it, and the loading floor SHALL show the
  bays Ready, Your review, Failing, Waiting, Changes and Draft, each with its
  crates and a list of "#n title", repository, author and age as text; the docked card SHALL already show the
  first pull request of the first non-empty bay, and pressing any crate or row
  SHALL swap it in place. The filter board (repository, your role, state,
  checks, author, search, sort) SHALL narrow crates and lists at once, show
  "Showing n of m" and Clear, and be kept only for the open page. The card's
  actions and confirms SHALL be the existing card's. Up to the aisles SHALL
  open an aisle per repository and Merged this week by day, within the
  existing merged-history bounds.

#### Scenario: Only the failing ones in one repository

- **WHEN** the user picks repository acme/world and checks Failing
- **THEN** only acme/world's pull requests with failing checks stay lit, the
  Failing bay reads "1 of 2", the lists show only matches, and the card shows #413

#### Scenario: A crate in the yard

- **WHEN** the user presses crate #98 in the yard from Town
- **THEN** the warehouse opens in place with #98's card docked open

#### Scenario: GitHub signed out

- **WHEN** the GitHub source is off, signed out or not yet answered
- **THEN** the warehouse stays closed as today and its sign and building open
  Integrations

#### Scenario: Detail goes out of date

- **WHEN** a ready pull request's detail expires without a new read
- **THEN** its crate leaves Ready for Waiting with "details out of date" and
  its unknown mark, on the floor and in the yard, and the sign's counts follow

#### Scenario: Phone

- **WHEN** the warehouse is open on a phone
- **THEN** the inside fills the width, the filter board is a Filter button
  opening a sheet, bays stack as one list, and the card is a bottom sheet
