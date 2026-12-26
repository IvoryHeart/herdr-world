## MODIFIED Requirements

### Requirement: Warehouse inside

The warehouse SHALL keep today's outside art and closed state, its crates and
sign SHALL show World's pull request bays, and it SHALL open in place, as
*Places that open in place* requires, from its building, sign, a yard crate or
its pile. Its loading floor SHALL show a storey per repository with World's
bays as swimlanes, a filter board and the card docked open; its second level
SHALL be Merged this week. Its inside SHALL be close-up art, never enlarged
Town art.

#### Scenario: Warehouse inside acceptance rules

- **WHEN** the user opens the warehouse while GitHub is connected
- **THEN** no agents SHALL stand in it, and the loading floor SHALL show the
  heads of the swimlanes Ready, Your review, Failing, Waiting, Changes and
  Draft once along its top, each with its name and count, and under them a
  storey per repository with open pull requests (everyone's, in the
  repositories World follows), in World's order of projects with open pull
  requests (the one whose latest open pull request was updated most recently
  first, ties by name), and no storey for a repository without one,
  each with a sign naming the repository and its count and its crates in the
  swimlane under each head, labelled "#n title", author and age as text;
  storeys past the room SHALL be reached by a floor pager. Opened from its
  building, sign or pile, the floor SHALL start at its first page and the
  docked card SHALL already show the first pull request of the first
  storey's first non-empty bay; opened from a yard crate, it SHALL show that
  crate's storey with its pull request docked. Pressing any crate SHALL swap
  the card in place. The filter board (repository,
  your role, state, checks, author, search, sort) SHALL narrow the storeys and
  lanes at once, show "Showing n of m" and Clear, and be kept only for the
  open page. The card's actions and confirms SHALL be the existing card's. A
  button naming the merged window in plain words with its count ("Merged this
  week: 5") SHALL open that window by day, within the existing merged-history
  bounds. The wall behind the swimlanes and the merged days SHALL be one
  plain colour, the storey signs' brown.

#### Scenario: Projects with open pull requests first, newest first

- **WHEN** acme/docs's pull request was updated an hour ago, acme/world's
  newest five hours ago and acme/old has only merged pull requests
- **THEN** acme/docs's storey comes before acme/world's, acme/old has none,
  and inside acme/world's lanes its newest pull request comes first
- **AND** a filter folds the storeys with no match away and the rest keep
  that order, and Sort orders the crates inside the lanes, never the storeys
- **AND** World derives that order once on the service and publishes it with
  the sources (`pullRequestProjects`), and every view that lists pull
  requests by project reads the published order, never one of its own
- **AND** opened from its sign, the warehouse starts on the first floor page
  with acme/docs's storey and its top pull request docked, even when
  acme/world holds a pull request ready to merge and acme/docs only a draft

#### Scenario: Readable headings

- **WHEN** the warehouse settles open on a desktop or a phone
- **THEN** every storey sign, lane head and crate label SHALL be text over the
  art in a colour that contrasts with the art under it, and SHALL fit its box
  at the zoom the warehouse opens at

#### Scenario: Only the failing ones in one repository

- **WHEN** the user picks repository acme/world and checks Failing
- **THEN** only acme/world's storey stays, the Failing head reads "1 of 2"
  and the lane shows only the match, and the card shows #413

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
  at the floor's foot opening a sheet, one storey shows at a time with its non-empty swimlanes
  stacked as one list, each under its own head, and a pager to the next
  floor, and the card is a bottom sheet
