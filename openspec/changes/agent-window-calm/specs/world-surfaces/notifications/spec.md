## ADDED Requirements

### Requirement: Notices speak plainly

A notice's detail SHALL be shown as a plain sentence. An error code before its
message, and the host the failed action ran on, SHALL NOT be shown in that
sentence; they SHALL stay one step away under Details, which SHALL show the raw
text and offer to copy it. One formatter SHALL do this for every notice in
every view.

#### Scenario: A plugin action fails

- **WHEN** a plugin action on host Default fails with
  `plugin_not_found: plugin not found`
- **THEN** the notice reads "That plugin is not installed on this host." and
  Details shows `Default: plugin_not_found: plugin not found` with Copy

#### Scenario: A plain detail

- **WHEN** a notice's detail is already a sentence and names no host
- **THEN** it is shown as is, without Details
