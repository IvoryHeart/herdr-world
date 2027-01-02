import { HARNESS_REGISTRY } from "../../../shared/harnessRegistry";
import type { TmuxConnectionProfile } from "../connections/profiles";

export const TMUX_FIXTURE_ID = "runtime-fixture-tmux";
const SOCKET = "/run/tmux-fixture.example/socket";
export const tmuxFixtureProfile: TmuxConnectionProfile = {
  id: TMUX_FIXTURE_ID,
  label: "Sample tmux",
  type: "local",
  runtime: "tmux",
  tmux_socket_path: SOCKET,
  enabled: false,
  auto_connect: false,
};
/** Testing only: exact synthetic identity, no process, socket or host is accessed. */
export function createTmuxFixture() {
  let incarnation = 100;
  return {
    matches: (profile: TmuxConnectionProfile) =>
      profile.id === TMUX_FIXTURE_ID &&
      profile.tmux_socket_path === SOCKET &&
      profile.type === "local",
    restart() {
      incarnation++;
    },
    async run(argv: string[]) {
      if (argv[0] === "ps")
        return HARNESS_REGISTRY.slice(0, 2)
          .map(
            (entry, index) =>
              `${index + 2} ${index + 2} ${index + 2} pts/fixture-${index} Fri Jan 1 00:00:00 2027 ${entry.id}`,
          )
          .join("\n");
      if (argv.includes("capture-pane"))
        return "Sample agent screen\nReviewing a synthetic change.\nNo real agent or shell is running.\n";
      return (
        HARNESS_REGISTRY.slice(0, 2)
          .map((entry, index) =>
            [
              "$0",
              "Sample agents",
              `@${index}`,
              entry.name,
              `%${index}`,
              `${index + 2}`,
              entry.id,
              "/fixture",
              "80",
              "24",
              "",
              String(incarnation),
              "100",
              SOCKET,
              "fixture",
              `/dev/pts/fixture-${index}`,
            ].join("\x1f"),
          )
          .join("\n") + "\n"
      );
    },
  };
}
