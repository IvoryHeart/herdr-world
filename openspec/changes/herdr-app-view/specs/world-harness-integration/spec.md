## ADDED Requirements

### Requirement: Herdr app integration

`herdr-world integration install|uninstall|status herdr-app` SHALL manage World's view in the Herdr app's own folder, beside the harness integrations and without being one of them. Its files SHALL be those of the running World release.

#### Scenario: Install and update

- **WHEN** the operator installs `herdr-app` and later updates World
- **THEN** World writes only its layout, its mod folder and its marker, and the update refreshes them
- **AND** an update or `sync` never installs the view where it is not installed

#### Scenario: What the person changed in the view

- **WHEN** the app has saved open desks or a chosen World in the layout and World is updated
- **THEN** a layout the release did not change stays as it is, and a changed one keeps the chosen World

#### Scenario: Files World did not write

- **WHEN** a layout or mod with World's name exists without World's marker, is a link, or has the name of a file a newer release brings
- **THEN** install, update and uninstall change nothing and name it

#### Scenario: An install cut short

- **WHEN** an install stops before its last file
- **THEN** the files stay marked as World's and the next install finishes it, a changed layout included

#### Scenario: Uninstall

- **WHEN** the operator uninstalls `herdr-app`
- **THEN** only World's files are removed and other layouts, mods and settings stay

#### Scenario: Files the app wrote into the view

- **WHEN** the Herdr app has written its own type and project files into World's mod folder, and the operator uninstalls and installs `herdr-app` again, by World or by the exported script
- **THEN** uninstall removes those app files with World's, an install over a mod folder holding only them puts the view back, and a mod folder holding anything else is still refused

#### Scenario: Install on a computer without World

- **WHEN** the operator runs `herdr-world integration export herdr-app`
- **THEN** it prints a shell script that writes the same files with the same refusals, holds no host, path or secret of this computer, and changes nothing here
