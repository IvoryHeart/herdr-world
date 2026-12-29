## Context

See proposal.md. Package replacement does not replace an already running executable. World already owns service registration and standalone/Homebrew upgrade handoff. Homebrew's formula sandbox cannot register a fresh user service.

## Decisions

- Reuse `service install` with an automatic admission option: fresh Linux/macOS installs register/start/enable the service; replacements must have World's generated marker and the same executable identity. Preserve a deliberately stopped service and refuse another installation or user-written definition. Configuration, token and data stay in their existing stores.
- Standalone fresh installs invoke automatic setup after runtime/integration setup. Replacements retain update finalization. Global npm postinstall invokes automatic setup through the version-checked launcher; local dependencies and Windows do not gain automatic startup.
- Document npm's `--foreground-scripts` so successful lifecycle output reaches the installing terminal. Script-disabled installs give no automatic handoff; document the explicit recovery command. The opt-out prevents automatic service mutation without deleting an installed service.
- Use a Homebrew shell one-liner outside the formula for fresh registration. Bare `brew upgrade` still uses the existing post-install handoff; no sandbox changes or second service manager.
- Homebrew [filters ordinary environment variables before formula evaluation](https://docs.brew.sh/Formula-Cookbook#using-environment-variables). Read `HOMEBREW_HERDR_WORLD_NO_SERVICE` in the formula and forward it as `HERDR_WORLD_NO_SERVICE` to update finalization; fresh terminal setup keeps the unprefixed option. Execute the generated Ruby handoff with a filtered environment in the formula regression, alongside the existing finalization opt-out cases for both platforms.
- Reuse platform acceptance rather than model OS package managers. Unit cases cover every admission class (missing, active/inactive matching, foreign/unmarked, opt-out, unsupported platform) and failures; disposable native journeys verify the actual manager, preserved data and authenticated served version. Package managers own install serialization; concurrent installs and externally edited definitions are outside these sequential channel contracts.

## Risks / Trade-offs

- A user service manager may be unavailable → keep installed bytes and report the failure plus the exact retry command.
- npm hides successful lifecycle output by default → documented commands opt into foreground scripts; `herdr-world url` recovers access information.
- Automatic setup changes first-install behavior → a documented service opt-out is independent of the existing runtime opt-out.
- Native acceptance needs disposable Linux and macOS accounts → CI/dispatcher executes it; the crew worker never starts World.

## Migration Plan

Existing running services restart only for their owning installation; stopped services remain stopped. Manual users can opt out, run World directly, or install its service later. No data migration is introduced.
