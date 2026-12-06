import type { PublishedHostReach } from "../../../shared/hostGrouping";
import { HostUnavailableError, type HostReach } from "./host";

type Reach = HostReach | { route: "local"; windows: boolean };
/** One probe (including failure) per owning runtime generation. No polling. */
export class HostReachPublication {
  private readonly known = new Map<string, PublishedHostReach>();
  constructor(private readonly changed: () => void) {}
  retain(ids: ReadonlySet<string>) {
    for (const id of this.known.keys()) if (!ids.has(id)) this.known.delete(id);
  }
  read(args: {
    runtime: object;
    id: string;
    generation: number;
    route: PublishedHostReach["route"];
    isCurrent(): boolean;
    probe(): Promise<Reach>;
  }): PublishedHostReach {
    const old = this.known.get(args.id);
    if (old?.generation === args.generation) return old;
    const identity = {
      connection_id: args.id,
      generation: args.generation,
      route: args.route,
    };
    const reading: PublishedHostReach = { ...identity, state: "reading" };
    this.known.set(args.id, reading);
    void Promise.resolve()
      .then(args.probe)
      .then(
        (reach) => {
          if (!args.isCurrent() || this.known.get(args.id) !== reading) return;
          const missing = reach.windows
            ? ["directory listing", "file metadata", "safe file operations"]
            : "stat" in reach
              ? [
                  ...(!reach.stat ? ["file metadata"] : []),
                  ...(!reach.realpath ? ["link resolution"] : []),
                ]
              : [];
          this.known.set(args.id, {
            ...identity,
            route: reach.route,
            state: "live",
            windows: reach.windows,
            missing,
            ...("stat" in reach ? { stat: reach.stat } : {}),
          });
          this.changed();
        },
        (error: unknown) => {
          if (!args.isCurrent() || this.known.get(args.id) !== reading) return;
          this.known.set(args.id, {
            ...identity,
            state: "unavailable",
            reason:
              error instanceof HostUnavailableError
                ? error.message
                : "This host's files are unavailable",
            ...(error instanceof HostUnavailableError && error.fix
              ? { fix: error.fix }
              : {}),
          });
          this.changed();
        },
      );
    return reading;
  }
}
