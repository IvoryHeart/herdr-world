## ADDED Requirements

### Requirement: Resident usage opens the observatory

Activating any resident's usage line, from Town or from Board, including
one whose usage is unknown, SHALL close Apartments, show Town and open the
observatory's sky chart grouped by Agent. A resident with usage rows this
week SHALL open with its agent's constellation card open; one without rows
SHALL open the chart with no card.

#### Scenario: Opening a resident from Board

- **WHEN** Board is shown and the user activates a resident's usage line in
  Apartments
- **THEN** Apartments closes, Town is shown and the observatory opens on the
  sky chart by Agent with that resident's card open

### Requirement: Resident unknown usage names its reason

A resident's unknown usage SHALL name its reason: one found in its
harness's history without usage agent IDs reads "Usage unknown: found in
its history, World kept no usage for it"; another without them reads
"Usage unknown: World did not record it while it ran"; one with IDs but no
row this week reads "Usage unknown: nothing recorded this week".

#### Scenario: Resident found in a harness history

- **WHEN** a resident World found asleep in its harness's history is listed
- **THEN** its line reads "Usage unknown: found in its history, World kept
  no usage for it"

## REMOVED Requirements

### Requirement: Resident unknown usage says why

**Reason**: Its last sentence named the retired Breakdown.

**Migration**: Resident unknown usage names its reason, without Breakdown.

### Requirement: Resident usage opens Breakdown

**Reason**: The Usage lens and its Breakdown are retired.

**Migration**: Resident usage opens the observatory.
