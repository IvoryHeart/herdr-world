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
  open pull requests from Sources and open in place to them (Warehouse inside);
  it SHALL NOT own another source poll, readiness rule or merge authority. Closed/unconfigured/error Sources SHALL
  remain distinguishable from an empty successful result.

#### Scenario: A merged pull request leaves the warehouse

- **WHEN** a subsequent admitted Sources observation reports a displayed PR merged
- **THEN** its crate leaves the open yard and its card and merge history use the
  same source identity, without treating an absent or failed observation as a merge

## ADDED Requirements

### Requirement: Warehouse inside

The warehouse SHALL keep today's outside, sign, yard and closed state, and
SHALL open in place, not in the place window, from its building, sign, a yard
crate or its pile. Its loading floor SHALL show the user's open pull requests
in World's bays with readable lists, one filter board, and the pull request
card docked open; no agents stand in it. Upstairs SHALL grow upward to an
aisle per repository and Merged this week.

#### Scenario: Warehouse inside acceptance rules

- **WHEN** the user opens the warehouse while GitHub is connected
- **THEN** the front wall SHALL fade to the loading floor with the bays Ready,
  Your review, Failing, Waiting, Changes and Draft, each with its crates and a
  list of "#n title", repository, author and age; the docked card SHALL already
  show the first pull request of the first non-empty bay, and pressing any
  crate or row SHALL swap it in place. The filter board (repository, your role,
  state, checks, author, search, sort) SHALL narrow crates and lists at once,
  show "Showing n of m" and Clear, and be kept only for the open page. The
  card's actions and confirms SHALL be the existing card's. Up to the aisles
  SHALL add an aisle per repository and Merged this week by day, within the
  existing merged-history bounds. Back, Escape and the location path SHALL
  step out one level at a time.

#### Scenario: Only the failing ones in one repository

- **WHEN** the user picks repository acme/world and checks Failing
- **THEN** only acme/world's failing pull requests stay lit, the Failing bay
  reads "1 of 2", the other bays' lists empty, and the card shows #413

#### Scenario: A crate in the yard

- **WHEN** the user presses crate #98 in the yard from Town
- **THEN** the warehouse opens in place with #98's card docked open

#### Scenario: GitHub signed out

- **WHEN** the GitHub source is off, signed out or not yet answered
- **THEN** the warehouse stays closed as today and its sign and building open
  Integrations

#### Scenario: Stale detail

- **WHEN** a pull request's detail is stale or partial
- **THEN** it sits in Waiting with "details out of date" and never in Ready

#### Scenario: Phone

- **WHEN** the warehouse is open on a phone
- **THEN** the inside fills the width, the filter board is a Filter button
  opening a sheet, bays stack as one list, and the card is a bottom sheet
