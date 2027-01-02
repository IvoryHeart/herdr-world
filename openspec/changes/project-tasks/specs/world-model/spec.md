## ADDED Requirements

### Requirement: Project task runs

World SHALL list a project's tasks from its own `package.json` scripts and `.vscode/tasks.json` and add no task file. A task SHALL run only when the user presses Run after seeing its exact command, in a new terminal in that room on the room's connection and generation. The run's state SHALL be a published terminal fact derived from its exit code, kept on that terminal, never from its output text.

#### Scenario: Run a test script

- **WHEN** the user picks the `test` script of a room's project and presses Run
- **THEN** a new terminal opens in that room running the shown command
- **AND** every view and `herdr-world ls --json` show the run as running

#### Scenario: A run ends

- **WHEN** the run's command exits
- **THEN** every view shows passed for exit code 0, otherwise failed with the exit code, with the time taken
- **AND** a failed run joins the finished items without a review mark until it runs again, an agent starts in its terminal or the terminal closes, and Desk lists it under To review while a running one stays In flight

#### Scenario: Lost contact

- **WHEN** World loses the run's host
- **THEN** the run shows as unknown and leaves the finished items

#### Scenario: A task World cannot run as VS Code would

- **WHEN** a `.vscode/tasks.json` task sets `options.env`, `options.shell`, `dependsOn` or a per-platform override
- **THEN** World does not offer it and names it, with the reason, as a problem of that file
- **AND** a task with `options.cwd` runs its command in that folder of the project
- **AND** a task whose command or arguments use `${workspaceFolder}` while its `options.cwd` is another folder is not offered, so a workspace-root path never resolves inside that folder

#### Scenario: Run again after the terminal moved

- **WHEN** the user changes folder in a run's terminal and then picks Run again
- **THEN** the task runs in the project folder it was started for, never the terminal's current folder
- **AND** if the room's project folder changed since, or that terminal is not idle because the task still runs there, World types nothing into it and opens a new terminal for the run

#### Scenario: A task file cannot be read

- **WHEN** a project's task file is malformed or unreadable
- **THEN** World names that file as unreadable and still lists the tasks of the other file

#### Scenario: Ask an agent to fix

- **WHEN** the user picks Ask agent to fix on a failed run and chooses an agent
- **THEN** that agent's Chat holds a message with the command and the run's last lines
- **AND** nothing is sent until the user sends it
