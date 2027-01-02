import { isTmuxProfile } from "../connections/profiles";
import {
  type ManagedConnectionProfile,
  type StartupLocalProfile,
  testConnectionProfile,
} from "../connections/profile-service";
import { testCoreConnectionProfile } from "../herdr-core/transport";
import {
  CONNECTION_PROFILE_FILE_VERSION,
  type ConnectionProfile,
  ConnectionProfileStore,
  isCoreProfile,
  type PersistedConnectionRegistry,
  validateConnectionProfile,
} from "../connections/profiles";
import {
  applyLiveConnectionChange,
  connectionServiceTarget,
  supportsLiveConnectionChanges,
} from "./connection-service";
import { STARTUP_DEFAULT_CONNECTION_ID } from "../connections/types";
import type { DiscoverHost } from "../connections/host-discovery";
import { forgetHostRuntime } from "../connections/hosts";
import {
  hostArgumentIsLegacy,
  offlineHosts,
  printHosts,
  runHostConnectionCommand,
} from "./host-connections";
import { HerdrClient } from "../terminal/herdr-client";
import { detectHerdrSetup } from "../herdr/bootstrap";
import {
  type CliCommand,
  type CliContext,
  displayPath,
  EXIT_FAILURE,
  EXIT_OK,
  parseCommandArgs,
  printJson,
  UsageError,
  wantsHelp,
} from "./command";
import {
  connectionRegistryPath,
  changeConnectionServiceState,
  type ListenerProbe,
  probeUrl,
  probeListener,
  readServiceSetup,
  restartRunningService,
  serviceHerdrSockets,
  serviceStatus,
  type ServiceSetup,
} from "./service-context";

export interface ConnectionsDependencies {
  probe?: ListenerProbe;
  test?: typeof testConnectionProfile;
  /** herdr-core connections: endpoint and `hello` only. */
  testCore?: typeof testCoreConnectionProfile;
  apply?: typeof applyLiveConnectionChange;
  /** Whether this computer has the Herdr TUI; `herdr status`'s detection. */
  herdrInstalled?: (implicit: StartupLocalProfile) => Promise<boolean>;
  discoverHost?: DiscoverHost;
}

function connectionsHelp(): string {
  return `List hosts and discover their installed runtimes.

Usage:
  herdr-world connections list [--json]
  herdr-world connections add <ssh destination> [--label <text>] [--windows] [--json]
  herdr-world connections add --local [--json]
  herdr-world connections discover <host id> [--json]
  herdr-world connections reconnect <host id | connection id> [--json]
  herdr-world connections test [<id>...] [--json]
  herdr-world connections add <id> --ssh <destination> [ssh options] [common options]
  herdr-world connections add <id> --control-socket <path> --client-socket <path>
                                [common options]
  herdr-world connections add <id> --core [--ssh <destination> [--windows]]
                                [--session <name>] [common options]
  herdr-world connections remove <id> [--restart]
  herdr-world connections set-default <id> [--restart]

Adding a host needs no runtime choice. World finds every registered runtime
(herdr-core and Herdr TUI today), connects each and reports its rooms. Discovery
repeats when a host connects or with discover. World keeps retrying a saved
host that drops, with growing waits; reconnect tries it at once and resets the
wait (the running World only). With none installed, the saved
host lists installation choices; installation is always your action. Once any
runtime is found, additional runtime choices belong to that host in Integrations.
The host catalogue groups this computer and each exact SSH destination; runtime
connection IDs and generations remain separate. Offline discovery saves for the
next start and cannot connect rooms until World runs.

With no ids, test checks every saved Herdr TUI connection and skips herdr-core.
With ids, test checks the named connections, including herdr-core through its
endpoint and hello. If any check fails, test exits 1.

Legacy runtime profile options (retained for existing scripts):
  --label <text>     display name (default: the id)
  --auto-connect     connect at startup and at once on a running World
  --default          make it the default connection
  --restart          also restart the managed service after applying the change

SSH add options:
  --remote-control-socket <path>, --remote-client-socket <path>
                     remote socket paths (default: inferred from the remote home)
  --windows          the SSH host runs Windows
  --herdr-path <path>, --session <name>
                     Windows host executable and Herdr session

herdr-core add options:
  --core             watch a herdr-core already running on this computer, or
                     on the --ssh host; World reads core.lock and never starts
                     core. --session names the core session (default: default).
                     The first saved connection keeps the local Herdr server
                     as the default; without the Herdr TUI, core is the
                     default and no Local profile is saved.

The profiles are the same ones the connection selector edits. While World serves,
it admits these changes live: auto-connect profiles connect, removed profiles
disconnect, and the default changes without restarting other connections or
browser sessions. On loopback, --restart remains available but is no longer needed
for the installed service; omit it for a development or preview World.
A service bound to one non-loopback address needs --restart to stop, save and start;
stop a foreground process on that address before editing.
HERDR_WORLD_DATA_DIR selects the World's data folder. Its live instance lock
records the service address; edits go there with that folder's own CLI token.
HERDR_WORLD_URL and HERDR_WORLD_TOKEN cannot redirect connection edits, and a
service owning a different registry refuses them. If the owner cannot be reached
or refuses, no offline write is attempted: check that World's address, data
folder and live catalogue before retrying, or stop it before editing offline.
With no live owner, edits hold registry ownership from read through save. Concurrent
successful edits accumulate; startup and discovery use the same ownership. A busy
or uncertain owner refuses the edit without writing. Process exit releases ownership;
never delete or replace connections.json.ownership.sqlite to force an edit.
Older services without an instance lock are checked at the installed service's
configured address.
SSH tests need a running remote Herdr and non-interactive SSH authentication.

Testing only: connections add runtime-fixture.example --preview-empty saves an
empty preview host, with no SSH or installation. Remove it with its printed host ID.
`;
}

const ADD_OPTIONS = {
  label: { type: "string" },
  ssh: { type: "string" },
  "control-socket": { type: "string" },
  "client-socket": { type: "string" },
  "remote-control-socket": { type: "string" },
  "remote-client-socket": { type: "string" },
  windows: { type: "boolean" },
  core: { type: "boolean" },
  "herdr-path": { type: "string" },
  session: { type: "string" },
  "auto-connect": { type: "boolean" },
  default: { type: "boolean" },
  restart: { type: "boolean" },
} as const;

/** Mirrors index.ts: explicit Herdr settings pin the process default. */
function explicitOverride(setup: ServiceSetup): boolean {
  return Boolean(
    setup.env.HERDR_SOCKET_PATH ||
      setup.env.HERDR_CLIENT_SOCKET_PATH ||
      setup.env.HERDR_SSH_HOST ||
      setup.env.HERDR_SESSION,
  );
}

function implicitDefault(
  context: CliContext,
  setup: ServiceSetup,
): StartupLocalProfile {
  const sockets = serviceHerdrSockets(context.runtime, setup.env);
  return {
    id: STARTUP_DEFAULT_CONNECTION_ID,
    label: "Default",
    type: "local",
    control_socket_path: sockets.socketPath,
    client_socket_path: sockets.clientSocketPath,
    auto_connect: true,
  };
}

function finishEdit(
  context: CliContext,
  action: string,
  id: string,
  restart: boolean,
): number {
  context.log(
    action === "add"
      ? `Added connection ${id}.`
      : action === "remove"
        ? `Removed connection ${id}.`
        : `Default connection is now ${id}.`,
  );
  if (restart) {
    const code = restartRunningService(context);
    if (code === 0) context.log("Restarted the service.");
    return code ?? EXIT_OK;
  }
  return EXIT_OK;
}

function profileFromFlags(
  id: string,
  values: Record<string, string | boolean | undefined>,
): ConnectionProfile {
  const label = (values.label as string | undefined) ?? id;
  const autoConnect = values["auto-connect"] === true;
  const ssh = values.ssh as string | undefined;
  if (values.core === true) {
    const used = [
      "control-socket",
      "client-socket",
      "remote-control-socket",
      "remote-client-socket",
      "herdr-path",
    ].find((key) => values[key] !== undefined);
    if (used) throw new UsageError(`--${used} cannot be combined with --core`);
    if (values.windows && ssh === undefined)
      throw new UsageError("--windows requires --ssh");
    return validateConnectionProfile({
      id,
      label,
      type: ssh === undefined ? "local" : "ssh",
      runtime: "herdr-core",
      ...(ssh === undefined ? {} : { ssh_destination: ssh }),
      ...(values.windows ? { remote_platform: "windows" } : {}),
      core_session: (values.session as string | undefined) ?? "default",
      core_state_dir: "",
      auto_connect: autoConnect,
    });
  }
  const sshOnly = [
    "remote-control-socket",
    "remote-client-socket",
    "windows",
    "herdr-path",
    "session",
  ];
  if (ssh === undefined) {
    const used = sshOnly.find((key) => values[key] !== undefined);
    if (used) throw new UsageError(`--${used} requires --ssh`);
    if (!values["control-socket"] || !values["client-socket"])
      throw new UsageError(
        "add needs --ssh <destination>, or both --control-socket and --client-socket",
      );
    return validateConnectionProfile({
      id,
      label,
      type: "local",
      control_socket_path: values["control-socket"],
      client_socket_path: values["client-socket"],
      auto_connect: autoConnect,
    });
  }
  if (values["control-socket"] || values["client-socket"])
    throw new UsageError("local socket options cannot be combined with --ssh");
  const windows = values.windows === true;
  return validateConnectionProfile({
    id,
    label,
    type: "ssh",
    ssh_destination: ssh,
    remote_control_socket_path:
      (values["remote-control-socket"] as string | undefined) ?? "",
    remote_client_socket_path:
      (values["remote-client-socket"] as string | undefined) ?? "",
    auto_connect: autoConnect,
    ...(windows ? { remote_platform: "windows" } : {}),
    ...(values["herdr-path"] !== undefined
      ? { remote_herdr_path: values["herdr-path"] }
      : {}),
    ...(values.session !== undefined ? { remote_session: values.session } : {}),
  });
}

export function createConnectionsCommand(
  dependencies: ConnectionsDependencies = {},
): CliCommand {
  const probe = dependencies.probe ?? probeListener;
  const test = dependencies.test ?? testConnectionProfile;
  const testCore = dependencies.testCore ?? testCoreConnectionProfile;
  const herdrInstalled =
    dependencies.herdrInstalled ??
    (async (implicit: StartupLocalProfile) =>
      (
        await detectHerdrSetup({
          ping: () => new HerdrClient(implicit.control_socket_path).ping(),
        })
      ).state !== "missing");
  return {
    name: "connections",
    summary: "list hosts, discover runtimes and edit connections",
    actions: [
      "list",
      "test",
      "add",
      "discover",
      "reconnect",
      "remove",
      "set-default",
    ],
    flags: [
      "--json",
      "--ssh",
      "--control-socket",
      "--client-socket",
      "--label",
      "--auto-connect",
      "--default",
      "--restart",
      "--remote-control-socket",
      "--remote-client-socket",
      "--windows",
      "--herdr-path",
      "--session",
      "--local",
      "--core",
    ],
    help: connectionsHelp,
    async run(args, context) {
      const implicitList = args[0] === undefined || args[0].startsWith("--");
      const action = implicitList ? "list" : args[0];
      if (wantsHelp(args)) {
        context.log(connectionsHelp());
        return EXIT_OK;
      }
      const rest = implicitList ? args : args.slice(1);
      const setup = readServiceSetup(context.runtime);
      const store = new ConnectionProfileStore({
        path: connectionRegistryPath(context.runtime, setup.env),
      });
      if (
        action === "discover" ||
        action === "reconnect" ||
        (action === "remove" && rest[0]?.startsWith("host-")) ||
        (action === "add" && !hostArgumentIsLegacy(rest))
      ) {
        return runHostConnectionCommand({
          action,
          rest,
          context,
          setup,
          store,
          initial: explicitOverride(setup)
            ? []
            : [implicitDefault(context, setup)],
          probe,
          apply: dependencies.apply,
          discover: dependencies.discoverHost,
        });
      }
      if (action === "list") {
        const target = connectionServiceTarget(context, setup);
        const serving =
          target.running || (target.managed && (await probe(target.access)));
        if (serving && supportsLiveConnectionChanges(target)) {
          const { values } = parseCommandArgs(rest, {
            json: { type: "boolean" },
          });
          const reply = await (dependencies.apply ?? applyLiveConnectionChange)(
            context,
            target,
            "list",
            { registry_path: store.path },
          );
          if (!reply.ok) {
            context.error(reply.error ?? "host catalogue unavailable");
            return EXIT_FAILURE;
          }
          if (values.json) printJson(context, reply.result);
          else
            printHosts(
              context,
              (reply.result as { hosts: Parameters<typeof printHosts>[1] })
                .hosts,
            );
          return EXIT_OK;
        }
      }
      let edit:
        | {
            id: string;
            values: Record<string, string | boolean | undefined>;
            profile?: ConnectionProfile;
          }
        | undefined;
      let restartAfterSave = false;
      if (action === "add" || action === "remove" || action === "set-default") {
        const { values, positionals } =
          action === "add"
            ? parseCommandArgs(rest, ADD_OPTIONS, 1)
            : parseCommandArgs(rest, { restart: { type: "boolean" } }, 1);
        const id = positionals[0];
        if (!id)
          throw new UsageError(`connections ${action} needs a connection id`);
        let profile: ConnectionProfile | undefined;
        if (action === "add") {
          try {
            profile = profileFromFlags(id, values);
          } catch (error) {
            if (error instanceof UsageError) throw error;
            throw new UsageError((error as Error).message, { cause: error });
          }
        }
        edit = { id, values, profile };
        // Do not load, validate against, or save a CLI snapshot while the service
        // owns the registry. Settings and CLI mutations share its admission queue.
        const target = connectionServiceTarget(context, setup);
        const serving =
          target.running || (target.managed && (await probe(target.access)));
        if (serving && values.restart === true && !target.managed) {
          context.error(
            "herdr-world connections: --restart controls the installed service; omit --restart to edit this World live, or stop and restart this foreground World directly. The registry was not changed.",
          );
          return EXIT_FAILURE;
        }
        if (serving && supportsLiveConnectionChanges(target)) {
          try {
            const reply = await (
              dependencies.apply ?? applyLiveConnectionChange
            )(context, target, action, {
              registry_path: store.path,
              id,
              profile,
              default: edit.values.default === true,
            });
            if (!reply.ok) {
              if (reply.code === "usage")
                throw new UsageError(
                  reply.error ?? "connection change refused",
                );
              throw new Error(reply.error ?? "connection change refused");
            }
          } catch (error) {
            if (error instanceof UsageError) throw error;
            context.error(
              `herdr-world connections: ${(error as Error).message}. No offline write was attempted; check the live catalogue before retrying, or stop that World before editing offline.`,
            );
            return EXIT_FAILURE;
          }
          return finishEdit(context, action, id, values.restart === true);
        }
        if (serving) {
          // Native live admission is loopback-only. Preserve the existing
          // save-and-restart path for a managed, specifically bound listener.
          let managed = false;
          try {
            const status = serviceStatus(context);
            managed = status.installed && status.active;
          } catch {
            /* foreground-only platform */
          }
          if (!managed || values.restart !== true) {
            context.error(
              `herdr-world connections: World at ${new URL(probeUrl(target.access)).origin} refuses live edits because they need loopback. Use --restart for a running managed service, or stop the foreground process first; the registry was not changed.`,
            );
            return EXIT_FAILURE;
          }
          // A running service retains a catalogue snapshot. Stop it before
          // taking offline ownership, then start it after releasing ownership.
          if (changeConnectionServiceState(context, "stop") !== EXIT_OK)
            return EXIT_FAILURE;
          restartAfterSave = true;
        }
      }
      const fromSnapshot = async () => {
        if (edit) {
          // Startup may have won since the first owner lookup. Recheck only
          // after ownership, before reading any snapshot. Never switch to an
          // offline write after a live request, or guess past a starting owner.
          const target = connectionServiceTarget(context, setup);
          if (
            target.running ||
            (target.managed && (await probe(target.access)))
          )
            throw new Error(
              "World started or is still serving; no offline edit was saved. Retry against its live catalogue or stop it first",
            );
        }
        const registry = store.load();
        // Copy: the explicit default is listed but must never reach a save.
        const profiles: ManagedConnectionProfile[] = registry
          ? [...registry.profiles]
          : [implicitDefault(context, setup)];
        const defaultId = explicitOverride(setup)
          ? STARTUP_DEFAULT_CONNECTION_ID
          : (registry?.default_connection_id ?? STARTUP_DEFAULT_CONNECTION_ID);
        if (registry && explicitOverride(setup))
          profiles.unshift(implicitDefault(context, setup));

        if (action === "list") {
          const { values } = parseCommandArgs(rest, {
            json: { type: "boolean" },
          });
          if (values.json) {
            printJson(context, {
              path: store.path,
              default_connection_id: defaultId,
              hosts: offlineHosts(store, profiles).list(),
              profiles: profiles.map((profile) => ({
                ...profile,
                default: profile.id === defaultId,
                saved: profile.id !== STARTUP_DEFAULT_CONNECTION_ID,
              })),
            });
            return EXIT_OK;
          }
          context.log(displayPath(store.path, context.runtime));
          if (!registry)
            context.log(
              "No saved profiles; Herdr World uses the default local connection.",
            );
          printHosts(context, offlineHosts(store, profiles).list());
          return EXIT_OK;
        }

        if (action === "test") {
          const { values, positionals } = parseCommandArgs(
            rest,
            { json: { type: "boolean" } },
            Number.POSITIVE_INFINITY,
          );
          const selected = positionals.length
            ? positionals.map((id) => {
                const profile = profiles.find((entry) => entry.id === id);
                if (!profile) throw new UsageError(`unknown connection: ${id}`);
                return profile;
              })
            : profiles;
          const results = await Promise.all(
            selected.map(async (profile) => {
              // Without ids, a saved herdr-core connection is skipped, not
              // failed. Name it to check its endpoint and hello (#1919).
              if (isTmuxProfile(profile))
                return {
                  id: profile.id,
                  ok: true,
                  skipped:
                    "tmux is read-only; its saved opt-in is managed in Connections",
                };
              if (!positionals.length && isCoreProfile(profile))
                return {
                  id: profile.id,
                  ok: true,
                  skipped: `run connections test ${profile.id} to check this herdr-core connection`,
                };
              try {
                const core = isCoreProfile(profile);
                const result = core
                  ? await testCore(profile)
                  : await test(profile);
                return {
                  id: profile.id,
                  ok: true as const,
                  ...(core ? { runtime: "herdr-core" } : {}),
                  version: result.version,
                  protocol: result.protocol,
                };
              } catch (error) {
                return {
                  id: profile.id,
                  ok: false as const,
                  error: (error as Error).message,
                };
              }
            }),
          );
          if (values.json) printJson(context, { results });
          else
            for (const result of results) {
              context.log(
                "skipped" in result
                  ? `skip  ${result.id}  ${result.skipped}`
                  : result.ok
                    ? `ok    ${result.id}  ${result.runtime ?? "Herdr"} ${result.version ?? "(unknown version)"}, protocol ${result.protocol}`
                    : `fail  ${result.id}  ${result.error}`,
              );
            }
          return results.every((result) => result.ok) ? EXIT_OK : EXIT_FAILURE;
        }

        if (
          action === "add" ||
          action === "remove" ||
          action === "set-default"
        ) {
          const { id, values: flagValues } = edit!;
          let next: PersistedConnectionRegistry | null;
          if (action === "add") {
            const profile = edit!.profile!;
            if (profiles.some((entry) => entry.id === id))
              throw new UsageError(`connection already exists: ${id}`);
            if (registry) {
              next = {
                ...registry,
                version: CONNECTION_PROFILE_FILE_VERSION,
                profiles: [...registry.profiles, profile],
              };
            } else if (explicitOverride(setup)) {
              if (isCoreProfile(profile))
                throw new UsageError(
                  "add a Herdr connection before a herdr-core one",
                );
              next = {
                version: CONNECTION_PROFILE_FILE_VERSION,
                default_connection_id: profile.id,
                profiles: [profile],
              };
            } else if (
              isCoreProfile(profile) &&
              !(await herdrInstalled(implicitDefault(context, setup)))
            ) {
              // Like the web UI: no Herdr TUI, so no Local profile; core is
              // the default (#935).
              next = {
                version: CONNECTION_PROFILE_FILE_VERSION,
                default_connection_id: profile.id,
                profiles: [profile],
              };
            } else {
              // Like the web UI, keep the implicit local server as a saved profile.
              const implicit = implicitDefault(context, setup);
              const seed: ConnectionProfile = {
                id: id === "local" ? "localhost" : "local",
                label: "Local",
                type: "local",
                control_socket_path: implicit.control_socket_path,
                client_socket_path: implicit.client_socket_path,
                auto_connect: true,
              };
              next = {
                version: CONNECTION_PROFILE_FILE_VERSION,
                default_connection_id: seed.id,
                profiles: [seed, profile],
              };
            }
            if (flagValues.default === true) {
              if (explicitOverride(setup))
                throw new UsageError(
                  "explicit Herdr settings in the service config remain the default connection",
                );
              next.default_connection_id = profile.id;
            }
          } else {
            if (
              !registry ||
              id === STARTUP_DEFAULT_CONNECTION_ID ||
              !registry.profiles.some((entry) => entry.id === id)
            )
              throw new UsageError(`no saved connection: ${id}`);
            if (action === "set-default") {
              if (explicitOverride(setup))
                throw new UsageError(
                  "explicit Herdr settings in the service config remain the default connection",
                );
              next = {
                ...registry,
                version: CONNECTION_PROFILE_FILE_VERSION,
                default_connection_id: id,
              };
            } else {
              if (
                registry.default_connection_id === id &&
                !explicitOverride(setup)
              )
                throw new UsageError(
                  "cannot remove the default connection; choose another default first",
                );
              const remaining = registry.profiles.filter(
                (entry) => entry.id !== id,
              );
              // Without explicit Herdr settings the last profile is always the
              // default, so only an explicit override can clear the registry.
              next = remaining.length
                ? {
                    ...registry,
                    version: CONNECTION_PROFILE_FILE_VERSION,
                    profiles: remaining,
                    ...(registry.hosts
                      ? { hosts: forgetHostRuntime(registry.hosts, id) }
                      : {}),
                    default_connection_id:
                      registry.default_connection_id === id
                        ? remaining[0].id
                        : registry.default_connection_id,
                  }
                : null;
            }
          }

          if (next) await store.save(next);
          else await store.clear();
          return EXIT_OK;
        }

        throw new UsageError(`unknown connections action: ${action}`);
      };
      if (!edit) return fromSnapshot();
      let startCode = EXIT_OK;
      let code: number;
      try {
        code = await store.withOwnership(fromSnapshot);
      } finally {
        // Even a validation/persistence refusal must restart a service that this
        // command stopped. Never start it while our registry lock is held.
        if (restartAfterSave)
          startCode = changeConnectionServiceState(context, "start");
      }
      if (code !== EXIT_OK) return code;
      finishEdit(context, action, edit.id, false);
      if (restartAfterSave && startCode === EXIT_OK)
        context.log("Restarted the service.");
      return startCode;
    },
  };
}
