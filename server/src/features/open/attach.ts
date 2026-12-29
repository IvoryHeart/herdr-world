import type { TuiConnectionProfile } from "../../connections/profiles";
import type { WorldOpenTarget } from "../../../../shared/worldOpen";

/**
 * The program that shows one Herdr TUI terminal in another terminal, for a
 * view outside the browser. `on_world_host`: it runs on World's own computer,
 * else on the agent's host. Herdr gives a terminal to one such viewer at a
 * time, so it takes over, as World's own page does.
 */
export type TerminalAttach = { on_world_host: boolean; argv: string[] };

/**
 * Null when there is none to run: a herdr-core terminal is shown by its own
 * address, and Windows hosts have no `env`.
 */
export function terminalAttach(
  target: WorldOpenTarget,
  /** The Herdr TUI connection it is on; undefined on herdr-core. */
  profile: TuiConnectionProfile | undefined,
  local: { platform: string; herdr: string },
): TerminalAttach | null {
  if (target.kind !== "agent" || !target.terminal_id) return null;
  if (!profile) return null;
  const show = ["terminal", "attach", target.terminal_id, "--takeover"];
  const at = (control: string, client: string) => [
    ...(control ? [`HERDR_SOCKET_PATH=${control}`] : []),
    ...(client ? [`HERDR_CLIENT_SOCKET_PATH=${client}`] : []),
  ];
  if (profile.type === "local")
    return local.platform === "win32"
      ? null
      : {
          on_world_host: true,
          argv: [
            "env",
            ...at(profile.control_socket_path, profile.client_socket_path),
            local.herdr,
            ...show,
          ],
        };
  if (profile.remote_platform === "windows") return null;
  return {
    on_world_host: false,
    argv: [
      "env",
      ...at(
        profile.remote_control_socket_path,
        profile.remote_client_socket_path,
      ),
      profile.remote_herdr_path || "herdr",
      ...(profile.remote_session ? ["--session", profile.remote_session] : []),
      ...show,
    ],
  };
}
