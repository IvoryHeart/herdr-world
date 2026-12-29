## MODIFIED Requirements

### Requirement: Honest prices and optional telemetry

Tokens SHALL remain visible independently of pricing.

#### Scenario: Usage prices and telemetry overlap

- **WHEN** World reports usage and optional telemetry
- **THEN** USD cost SHALL be labelled an estimate from disjoint token categories and a versioned exact-model price table; missing/unknown rates SHALL produce null rather than zero or an invoice claim. Logs SHALL win for matching harness message/turn identity. Unidentified overlapping OTel totals SHALL be labelled comparisons and excluded from totals. OTel totals MAY contribute for an explicitly identified scope with no log connector coverage. Missing, stale, partial and unsupported source states SHALL remain visible to every view consuming the shared response.

#### Scenario: Unknown price
- **WHEN** usage names a model absent from every price list and from your own rates
- **THEN** its tokens are present and estimated cost is null

#### Scenario: Overlapping telemetry
- **WHEN** OTel reports usage already covered by a log event or reports an aggregate without sufficient disjoint-scope evidence
- **THEN** the log counts once and the unidentified aggregate remains a labelled comparison outside totals

#### Scenario: Source unavailable after success
- **WHEN** a source that previously succeeded cannot be refreshed
- **THEN** its retained bounded observation is explicitly stale and is never presented as fresh zero

#### Scenario: Fresh World prices usage
- **WHEN** a World with no price setting and no network reads usage of a model in the built-in list
- **THEN** each row carries an estimated cost from the built-in list shipped with the release and its version, and World makes no network request

#### Scenario: Daily price list
- **WHEN** the daily download is switched on
- **THEN** World fetches one fixed public price-list URL at most once a day without credentials or user data, within size and time limits, and uses it only when it is a valid price list
- **AND** a missing, broken, oversized or slow download keeps the last good list, and every view says the download failed, why, and the date of the list kept

#### Scenario: Your own rates
- **WHEN** your own rates name a model, in Settings or in the older settings-file entry
- **THEN** they price that model ahead of both lists; rates saved in Settings replace the older entry, and changes go through World's setting command and its history

#### Scenario: One price status for every view
- **WHEN** City hall, Settings or the usage CLI show prices
- **THEN** they show the one price status World publishes: the list in use and its date, the count of your own rates, a failed download, and that on a flat plan the dollars are what the use would cost at API prices; reported cost and estimated cost are never summed
