## MODIFIED Requirements

### Requirement: Eviction and resident bounds

Evict SHALL require the Evict… then Evict confirmation, forget the resident and
leave its host transcript intact. Later census SHALL NOT recreate it; running
again followed by an ending World observes MAY do so. Apartments SHALL list
residents from World's agent store only, at most the 5,000 that moved out most
recently regardless of age, and SHALL never trim the records automatically.

#### Scenario: Census sees an evicted transcript

- **WHEN** a later pass encounters a session the user evicted
- **THEN** it stays absent until it runs again and World witnesses its ending

#### Scenario: A session World did not start

- **WHEN** the census finds a session in a harness history that no World agent ran
- **THEN** World records it as an ended agent record holding that conversation, and Apartments lists it from the agent store like every other resident

#### Scenario: More than 5,000 residents

- **WHEN** the agent store holds more residents than the bound
- **THEN** Apartments lists the 5,000 that moved out most recently and every record stays in the store
