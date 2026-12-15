## ADDED Requirements

### Requirement: Factory Reviewer skill requirements

World SHALL seed the Codex Reviewer with its review instructions and no required skills. On upgrade, World SHALL refresh a saved Reviewer that matches the former factory profile in full and preserve customized or deleted profiles.

#### Scenario: Hire the factory Reviewer

- **WHEN** the owner hires the factory Reviewer on a ready Codex host without `code-review`
- **THEN** World starts it with its review instructions, without requiring that skill

#### Scenario: Upgrade from an earlier starter

- **WHEN** World upgrades a saved Reviewer matching the former factory profile
- **THEN** it drops the former required skill once
- **AND** a subsequent user save can require that skill again

#### Scenario: An edit restored every former factory value

- **WHEN** an owner removed and intentionally re-added `code-review` before upgrading and every saved field matches the former factory profile
- **THEN** the upgrade also removes the skill from that profile because existing records have no per-profile edit history
- **AND** the owner can add the skill again after upgrade

#### Scenario: Hire a customized Reviewer with a missing skill

- **WHEN** a customized Reviewer requires a skill that World confirms is absent on the destination harness
- **THEN** the skill selection survives upgrade and World refuses the launch with the missing skill named
