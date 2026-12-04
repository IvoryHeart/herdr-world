## ADDED Requirements

### Requirement: GitHub issue scope

GitHub's todo issues SHALL be the open issues assigned to the user and the
open issues in the repositories the user lists under GitHub in Settings →
Integrations. The list SHALL hold at most twenty `owner/name` repositories in
the order entered, stored with the other GitHub source settings in
`settings.json`. An issue matched by both searches SHALL be one item that
keeps GitHub's identity (repository, number and URL) and state; World SHALL
keep no second copy of todo state.

#### Scenario: Two listed repositories

- **WHEN** the user lists `example-org/web-app` and `example-org/api`
- **THEN** their open issues appear in the todo list beside the issues
  assigned to the user, each once, and follow GitHub on every refresh
- **AND** removing a repository removes its issues on the next refresh

#### Scenario: A wrong repository list

- **WHEN** the user enters a name that is not `owner/name`, a repeat or a
  twenty-first repository
- **THEN** World refuses the list with a message naming the problem and keeps
  the saved one

### Requirement: GitHub issue paging and coverage

The service SHALL read each issue search fifty at a time up to 200 issues and
SHALL ask GitHub how many matched. When a search read less than it matched, or
a page failed, the service SHALL publish the shortfall once as the source's
issue coverage (shown, matched when known, and its words), counting each
matched issue once. Every view that lists issues SHALL show those words
rather than compute its own, and a first page SHALL NOT be presented as the
whole list.

#### Scenario: More issues than the bound

- **WHEN** a listed repository has 260 open issues
- **THEN** World reads 200 and every view that lists issues shows
  "Showing 200 of 260 GitHub issues."

#### Scenario: An issue in both sets

- **WHEN** a listed repository has 260 open issues and 60 of them are
  assigned to the user
- **THEN** World shows all 260 once and reports no shortfall
- **AND** the listed-repository search leaves out the user's assigned issues,
  so the two searches' counts add up without counting an issue twice

#### Scenario: A failed page

- **WHEN** a later issue page fails after GitHub counted the matches
- **THEN** World keeps the issues it read and shows how many it read of how
  many matched; when the first page failed it says GitHub did not answer for
  the rest

### Requirement: GitHub issue links to agents

World SHALL link an agent to a GitHub issue only through the issue URL the
agent reported (`herdr-world agent-checkout --pr`), or through an issue number
standing alone in the branch of its checkout when the issue's repository is
one of that checkout's GitHub remotes on its own connection. A bare number
SHALL NOT link an issue in another repository.

#### Scenario: Branch names an issue

- **WHEN** an agent's checkout is on `fix-123-thing` and its GitHub remote is
  a repository whose open issue #123 World lists
- **THEN** that agent is linked to the issue in every view that shows its
  pull request links, and an issue #123 in another repository is not linked
