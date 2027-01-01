# Herdr World

<p align="center">
  <img src="./web/public/herdr-world-logo.svg" alt="Herdr World ram mark" width="128" />
</p>

See your coding agents, answer their questions and review their work from a
browser or phone. World connects to local and SSH hosts and shows them together.

<p align="center">
  <a href="https://herdr.world/film/"><img src="./docs/images/herdr-world-film.jpg" alt="Play the Herdr World film: a pixel-art town with a post office, a red bus and an office of coding agents" width="720" /></a><br />
  <a href="https://herdr.world/film/">Watch: Promoted to CEO, 110 s</a>
</p>

Chat with us on [Discord](https://discord.gg/7E82afgBTQ) · Ask questions in [Discussions](https://github.com/IvoryHeart/herdr-world/discussions).

Using World? [Tell us](https://github.com/IvoryHeart/herdr-world/discussions/categories/show-and-tell) what you use it for and what's missing.

## Runtimes

World works with the **Herdr TUI**, **herdr-core**, or both on one computer.
**herdr-core is primary when installed and connected**: new agents use it unless
you choose a Herdr TUI room. World discovers both on each host; each runtime keeps
its own connection identity for safe operations.

- **herdr-core:** install it with the [official instructions](https://github.com/herdrdev/herdr-core)
  or World's setup below. With core already running and no Herdr TUI, World's
  first run connects to it automatically and makes it the default. With both
  installed, World finds both. Add another host with
  `herdr-world connections add you@host.example`, or use the existing runtime
  controls in **Hosts → Manage connections → Add herdr-core**. Choose **This computer**, **A Unix host over SSH** or
  **A Windows host over SSH** and connect. Keep session **default** unless you changed
  `HC_SESSION`. Windows core needs Windows x64 and PowerShell; over SSH, install
  and start it on Windows first and use SSH key login.
- **Herdr TUI:** [install Herdr](https://herdr.dev), then run
  `herdr-world herdr setup` to start it now and at login. World connects locally;
  use **Add Local** if needed. For another computer, install and start the Herdr
  TUI there, then add an **SSH** connection with its OpenSSH alias or
  `you@host.example`. Select **Windows** for a Windows SSH host.

World's verified current Herdr TUI range is **0.9.0–0.9.5**; its verified
core baseline is **herdr-core 0.1.22**. Installing herdr-core from World fetches
the newest core release (0.1.23 when World 0.4.1 shipped), which World supports
too. For older/newer versions, platform limits
and each capability, see the [runtime support table](openspec/specs/herdr-core-runtime/notes.md#runtime-support).
Connection and retry never install or start herdr-core.

## Quick start

1. Choose one World install channel:

   | Channel | Install |
   | --- | --- |
   | Standalone, Linux/macOS | Run the command below; add `~/.local/bin` to `PATH`. |
   | Homebrew, Linux/macOS | Follow the formula trust step below, then `brew install IvoryHeart/tap/herdr-world && herdr-world service install --automatic`. |
   | npm, including Windows | `npm install --global --foreground-scripts @ivoryheart/herdr-world` (Node.js 22.14.0+). |
   | Windows archive | Extract the matching x64 or ARM64 [release](https://github.com/IvoryHeart/herdr-world/releases/latest); run `herdr-world.exe`. |

   ```bash
   curl -fsSL \
     https://github.com/IvoryHeart/herdr-world/releases/latest/download/install-herdr-world.sh \
     | HERDR_WORLD_VERSION= sh
   ```

   Homebrew users: formula definitions run Ruby code with your user privileges.
   If you trust IvoryHeart's stable and RC formulas, grant those two formulas
   permission before installing (Apple Silicon, Intel and Linux):

   <!-- homebrew-install -->
   ```bash
   brew trust --formula IvoryHeart/tap/herdr-world IvoryHeart/tap/herdr-world-rc
   brew install IvoryHeart/tap/herdr-world
   ```

   Homebrew loads the RC formula to check its conflict with stable; this does not
   install the RC. Trust covers future updates of these two formulas, without
   trusting the whole tap. See [Homebrew's trust policy](https://docs.brew.sh/Tap-Trust).
   If you do not accept that trust, choose another install channel above. If
   `brew trust` is unavailable, run `brew update` first.

   Finish Homebrew setup in the same terminal:

   ```bash
   herdr-world service install --automatic
   ```

2. Get a runtime ready:

   | Already installed | What to do |
   | --- | --- |
   | Only herdr-core | Run `hc server start`; World's first run finds it and makes it the default. No Herdr TUI is needed. |
   | Only Herdr TUI | Run `herdr-world herdr setup`. |
   | Both | Start both; World discovers and connects both on this computer. |
   | Neither | Standalone installs core. With the other channels, use World's runtime setup or run `herdr-world herdr upgrade --install`. |

   Setup starts a new core now and at login, including Windows x64. Existing
   runtimes are kept. `HERDR_WORLD_SKIP_HERDR=1` skips automatic setup.
   Set `HERDR_WORLD_NO_SERVICE=1` in your installing terminal to keep World manual;
   it is independent of the runtime opt-out. For Homebrew, export it before the
   whole command so the service setup step sees it. For later Homebrew upgrades,
   use `HOMEBREW_HERDR_WORLD_NO_SERVICE=1 brew upgrade herdr-world` to keep
   restarts manual; Homebrew filters unprefixed variables.
3. On Linux/macOS, World is already running as your user service and starts again
   at login. The standalone installer ends by opening World signed in; otherwise
   run `herdr-world open`. If your terminal says `herdr-world: command not
   found`, paste the `export PATH=…` line the installer printed, or use the
   full path it shows. The service listens on your network so you can add a
   phone; every device must sign in. To keep it on this computer only, set
   `HOST=127.0.0.1` in the service config and run
   `herdr-world service restart`. **Town** opens first. On Windows, or after opting
   out, run `herdr-world` and then `herdr-world open` in another terminal.
   If no runtime is running, choose **Set up herdr-core**, or **Use the Herdr
   TUI instead**, and confirm. **Hosts → Manage connections** also offers
   **Install herdr-core…** locally and on saved Unix SSH hosts.
4. Choose **New agent**, select an installed harness you have signed in to,
   and start it. With none installed, New agent lists the harnesses World
   supports and how to install each: install one, sign in to it, then
   **Check again**. Tap its desk for Chat or Terminal. With core, the launcher
   says **Starts in herdr-core**.

Rerun the standalone installer, use
`brew update && brew upgrade IvoryHeart/tap/herdr-world` after the trust step, or run
`npm install --global --foreground-scripts @ivoryheart/herdr-world@latest` to
update. A running managed service from that installation switches to the new
version automatically, preserving config and data. Bare Homebrew installation
prints `herdr-world service install` for initial setup. npm needs lifecycle
scripts enabled; see [upgrade recovery and served-version verification](./docs/DEPLOYMENT.md#upgrade-an-npm-managed-service).

Standalone replacements and `herdr-world update` refresh Herdr TUI integrations and World's
[harness skills](./docs/harness-integrations.md); they leave an installed core
unchanged. See [deployment](./docs/DEPLOYMENT.md) for upgrades, services and SSH.

## Signing in

- **This computer:** run `herdr-world open`. It opens your browser signed in.
- **Another device:** in World, open **Settings → Add a device**, or run
  `herdr-world pair` on the World computer. Scan the QR code, or open World's
  address on the device and type the 6-digit code. Codes work once, for two
  minutes. For a World you started by hand, turn on **Let devices on my
  network connect** first.
- **No screen** (SSH): `herdr-world open` prints World's address and a 6-digit
  code to type on the device you sign in from, and the `ssh -L` line to use
  if that address can't be reached.
- **Locked out:** run `herdr-world open` on the World computer, or scan the QR
  code. The recovery key also signs in where a password is asked; see it with
  `herdr-world auth show --reveal`.
- **Wrong codes:** a code stops working after five wrong tries; show a new one
  and it works at once, also behind a proxy.

**Settings → Devices and password** lists signed-in devices, signs one or all
others out, and lets you choose your own password.

## Choose your layout

| View | Use it to |
| --- | --- |
| **Town** | See agents at desks and find waiting agents at reception. |
| **Board** | Arrange cards and notes, and follow pull requests in the Work lens. |
| **Desk** | Work through Needs you, To review and In flight. |
| **Spaces** | Focus one Herdr TUI workspace's terminals and repository tools. |
| **Herdr app** | Walk the same town in the [Herdr desktop app](herdr/README.md), with desks that open as its own terminals. |

**Hosts** filters the overview. It never disconnects a host or redirects an
open terminal. **/**, **Ctrl+F** or **Ctrl+K** (**Cmd+K** on Mac) opens
**Find or act**; on phones, use the corner view menu. Town's sky button below
**ALL** sets the time of day and the weather. Amber light means someone needs you.

Town's buildings open in place. Choose a host in Apartments, Library,
Observatory or University. The Library, file moves and Chat need no Python
on other hosts.

GitHub pull requests appear after `gh auth login` for the account running
World. Add Jira in **Settings → Integrations**.

## Screenshots

These captures use synthetic work. Town and Board show 0.3.0; Chat, Files,
Changes and Spaces show 0.2.7. Click an image for full resolution.

### Desktop

| Town: buildings, receptions, expenses and fuel | Town desks: each agent's current step |
| --- | --- |
| [![Town with two host buildings, receptions holding waiting and finished agents, the expenses billboard, the fuel board and the post office](./docs/images/herdr-world-desktop-town.png)](./docs/images/herdr-world-desktop-town.png) | [![Town zoomed in to the desks, with thought bubbles naming each working agent's step](./docs/images/herdr-world-desktop-town-steps.png)](./docs/images/herdr-world-desktop-town-steps.png) |

[![Board with one host zone: room cards linked to agent and terminal cards, with steps, a question, finished work, expenses and subscription gauges](./docs/images/herdr-world-desktop-board.png)](./docs/images/herdr-world-desktop-board.png)

[![Spaces with the workspace list and a live terminal](./docs/images/herdr-world-desktop-spaces.png)](./docs/images/herdr-world-desktop-spaces.png)

Agents open in one window with Chat, Terminal, Files and Changes. See
[Chat](./docs/CHAT.md) or the [review exercise](./docs/TUTORIAL.md#daily).

| Chat | Files | Changes |
| --- | --- | --- |
| [![Town with an agent window docked on Chat, showing its report on a README change](./docs/images/herdr-world-desktop-chat.png)](./docs/images/herdr-world-desktop-chat.png) | [![Board Inspector previewing the demo guide](./docs/images/herdr-world-desktop-files.png)](./docs/images/herdr-world-desktop-files.png) | [![Board Inspector showing the README section the agent added](./docs/images/herdr-world-desktop-changes.png)](./docs/images/herdr-world-desktop-changes.png) |

### Mobile

| Town | Chat | Board | Spaces |
| --- | --- | --- | --- |
| [![Town at phone width: a reception with a waiting agent and room cards](./docs/images/herdr-world-mobile-town.png)](./docs/images/herdr-world-mobile-town.png) | [![An agent's Chat on a phone](./docs/images/herdr-world-mobile-chat.png)](./docs/images/herdr-world-mobile-chat.png) | [![Board close-up of a note strung to an agent](./docs/images/herdr-world-mobile-board.png)](./docs/images/herdr-world-mobile-board.png) | [![Spaces terminal and touch controls](./docs/images/herdr-world-mobile-spaces.png)](./docs/images/herdr-world-mobile-spaces.png) |

## Install as a PWA

**PWA installation is recommended for daily use:** a separate app window without
browser tabs or the address bar. Open and authenticate with Herdr World, then install:

- **iPhone/iPad Safari:** Share -> Add to Home Screen.
- **macOS Safari 17+:** File -> Add to Dock.
- **Chrome/Edge:** browser menu -> Install app.

The process must stay running and reachable. **PWA mode is not offline access.**

## Documentation

- [Website](https://herdr.world/) and
  [hands-on tutorial](https://herdr.world/tutorial/)
  ([Markdown](./docs/TUTORIAL.md)): [Town](./docs/TUTORIAL.md#town),
  [Board](./docs/TUTORIAL.md#board), [Desk](./docs/TUTORIAL.md#desk), terminal/file review, mobile,
  and private remote access.
- [Chat](./docs/CHAT.md): reading and replying to agents, answering their
  prompts, and which harnesses Chat supports.
- [Features and shortcuts](openspec/specs/world-surfaces/notes.md), including the
  [agent CLI](openspec/specs/world-surfaces/needs-you/notes.md#agent-cli-herdr-world---skill): run
  `herdr-world --skill` to teach an agent to change World.
- [Deployment](./docs/DEPLOYMENT.md): installation, configuration, services, builds.
- [Architecture](./docs/ARCHITECTURE.md): system contracts.
- [Find a feature](docs/agent-development.md#find-a-feature) and
  [foundation source guide](./docs/foundation-guide.md): contracts, module owners,
  request paths, and focused tests for contributors and agents.
- [Development](./docs/development.md), [packaging](./docs/packaging.md), and
  [release process](./docs/release.md), and [screenshot capture](./docs/SCREENSHOTS.md).
- [Security](./SECURITY.md) and [contributing](./CONTRIBUTING.md).

## Development

Use Bun 1.4.4 or newer and a running Herdr TUI or herdr-core runtime:

```bash
bun install --frozen-lockfile
# Run in separate terminals:
bun run dev:server
bun run dev:web
```

Open <http://localhost:5173>. See [CONTRIBUTING.md](./CONTRIBUTING.md) for checks
and pull requests.

## Security

Herdr World controls terminals and modifies real files. Keep the default loopback
binding. Every listener requires login with a 8–1024-character configured password (15+ recommended)
or a generated persistent token; read [SECURITY.md](./SECURITY.md) before allowing another device access.

### What World sends

Nothing, unless you say yes. World can send one short "I'm running" note a day
with its version, the system type, how it was installed and how many days it ran
this week: no name, address, path, agent or project. It asks once in Settings
(**See what would be sent** shows the exact note); change it any time in
**Settings → This World → Privacy**. No collector address ships, so nothing is
sent until one is set with `HERDR_WORLD_USAGE_PING_URL`, and
`HERDR_WORLD_USAGE_PING=off` turns it off for good. Details:
[SECURITY.md](./SECURITY.md#what-world-sends).

## License

Code: [MIT](./LICENSE). Bundled dependencies, fonts and brand assets retain their
original terms; see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) and the
generated [dependency licence texts](./DEPENDENCY_LICENSES.md).
