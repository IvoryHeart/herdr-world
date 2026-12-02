## ADDED Requirements

### Requirement: Archipelago in the World shell

The shell SHALL offer the Archipelago as a World view with its own route,
`/archipelago`, placed before Town in the view switcher and in phone
navigation. Town SHALL remain the default view.

#### Scenario: Archipelago in the World shell acceptance rules

- **WHEN** World presents the shared shell
- **THEN** the World root and unknown paths still resolve to Town, and the
  Archipelago loads only when first shown.

  It SHALL render inside the shared World shell without a second top bar and
  SHALL use the shell's Needs you, search slot, common settings menu and
  shared Inspector, so a terminal opened from the Archipelago stays the same
  presentation after switching views.

#### Scenario: Open the Archipelago

- **WHEN** the user presses Archipelago in the view switcher
- **THEN** the address shows `/archipelago`, the view loads with its world, and switching to Town keeps any open terminal

#### Scenario: Order in the switcher

- **WHEN** the shell lists its views
- **THEN** Archipelago comes immediately before Town, and loading the World root still shows Town
