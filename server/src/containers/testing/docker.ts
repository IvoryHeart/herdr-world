/**
 * A fake Docker for container tests (openspec share-world, D11): it keeps
 * the containers World runs and answers `info`, `image inspect`, `ps`, `run`,
 * `container inspect`, `start`, `stop`, `rm`, `volume ls` and `volume rm` the way Docker's command line
 * prints them. `inspect` is worked out from the `run` argv, so a test can
 * change one thing (`change`) and see it noticed.
 */
import { runOptions } from "../container-check";
import type { EngineRun } from "../engines";
import { PAIR_BOX_RECIPE } from "../placement";

type Inspected = {
  Id: string;
  Name: string;
  State: { Status: string };
  Config: Record<string, unknown>;
  HostConfig: Record<string, unknown>;
  NetworkSettings: Record<string, unknown>;
  Mounts: Record<string, unknown>[];
};

const pairs = (entries: readonly string[], separator = "=") =>
  Object.fromEntries(
    entries.map((entry) => {
      const at = entry.indexOf(separator);
      return [entry.slice(0, at), entry.slice(at + 1)];
    }),
  );

const megabytes = (value = "") => Number(value.replace("m", "")) * 1024 * 1024;

/** One `--mount` option as Docker lists it in `Mounts`. */
function mountOf(option: string): Record<string, unknown> {
  const parts = option.split(",");
  const { type, src, dst } = pairs(parts.filter((part) => part.includes("=")));
  return {
    Type: type,
    ...(type === "volume" ? { Name: src, Source: `/volumes/${src}` } : {}),
    ...(type === "bind" ? { Source: src } : {}),
    Destination: dst,
    RW: !parts.includes("readonly"),
  };
}

/**
 * What `docker container inspect` prints for a container made by `argv`.
 * Podman prints its log limit as a size in words ("20MB") instead.
 */
export function inspectedFrom(
  argv: readonly string[],
  id: string,
  podmanLogSize?: string,
): Inspected {
  const one = (name: string) => runOptions(argv, name)[0] ?? "";
  const network = one("network");
  return {
    Id: id,
    Name: `/${one("name")}`,
    State: { Status: "running" },
    Config: {
      Hostname: one("hostname"),
      User: one("user"),
      WorkingDir: one("workdir"),
      Image: argv.at(-1),
      Env: [...runOptions(argv, "env"), "PATH=/usr/local/bin:/usr/bin:/bin"],
      Labels: pairs(runOptions(argv, "label")),
      Entrypoint: ["/usr/local/bin/pair-box-entrypoint"],
    },
    HostConfig: {
      Binds: null,
      LogConfig:
        podmanLogSize === undefined
          ? {
              Type: one("log-driver"),
              Config: pairs(runOptions(argv, "log-opt")),
            }
          : { Type: one("log-driver"), Size: podmanLogSize },
      NetworkMode: network,
      PortBindings: {},
      RestartPolicy: { Name: "no", MaximumRetryCount: 0 },
      CapAdd: runOptions(argv, "cap-add").map((cap) => `CAP_${cap}`),
      CapDrop: runOptions(argv, "cap-drop"),
      Devices: [],
      DeviceRequests: null,
      GroupAdd: null,
      Init: argv.includes("--init"),
      IpcMode: one("ipc"),
      PidMode: "",
      Privileged: false,
      PublishAllPorts: false,
      ReadonlyRootfs: argv.includes("--read-only"),
      SecurityOpt: runOptions(argv, "security-opt"),
      Tmpfs: pairs(runOptions(argv, "tmpfs"), ":"),
      UTSMode: "",
      UsernsMode: "",
      Memory: megabytes(one("memory")),
      MemorySwap: megabytes(one("memory-swap")),
      NanoCpus: Number(one("cpus")) * 1e9,
      PidsLimit: Number(one("pids-limit")),
      MaskedPaths: ["/proc/kcore"],
    },
    NetworkSettings: { Networks: { [network]: {} } },
    Mounts: runOptions(argv, "mount").map(mountOf),
  };
}

const volumesOf = ({ Mounts }: Inspected) =>
  Mounts.filter(({ Type }) => Type === "volume").map(({ Name }) =>
    String(Name),
  );

/** What `image inspect` prints for an image built from this recipe. */
export const inspectedImage = (recipe = PAIR_BOX_RECIPE) =>
  JSON.stringify([{ Config: { Labels: { "pair-box.recipe": recipe } } }]);

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const no = (stderr: string, code = 1) => ({ code, stdout: "", stderr });

/** `engine: "podman"` answers Podman's commands the same way, with its log size in words. */
export function fakeDocker({
  engine = "docker",
}: {
  engine?: "docker" | "podman";
} = {}) {
  const containers = new Map<string, Inspected>();
  const calls: string[][] = [];
  let instances = 0;
  const world = {
    /** Whether the pair-box image is there. */
    image: true,
    /** Which recipe that image says it was built from. */
    recipe: PAIR_BOX_RECIPE,
    /** The named volumes; `run` makes the ones it mounts. */
    volumes: new Set<string>(),
    /** Whether the daemon answers. */
    up: true,
    /** The log size Podman's inspect prints for a container it made. */
    podmanLogSize: "20MB",
  };
  const at = (key = "") =>
    [...containers.values()].find(
      ({ Id, Name }) => Name === `/${key}` || (key && Id.startsWith(key)),
    );
  const state = (key: string | undefined, status: string) => {
    const found = at(key);
    if (!found) return no(`Error: No such container: ${key}`);
    found.State.Status = status;
    return ok(`${key}\n`);
  };
  const run: EngineRun = async (argv) => {
    calls.push(argv);
    if (argv[0] !== engine)
      throw Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" });
    if (!world.up) return no("Cannot connect to the Docker daemon");
    const [, verb, second] = argv;
    if (verb === "info")
      return ok(
        JSON.stringify({ ServerVersion: "29.0.0", SecurityOptions: [] }),
      );
    if (verb === "image")
      return world.image
        ? ok(inspectedImage(world.recipe))
        : no("Error: No such image");
    if (verb === "ps")
      return ok(
        [...containers.values()]
          .map(({ Id, Name, Config, State }) =>
            JSON.stringify({
              ID: argv.includes("--no-trunc") ? Id : Id.slice(0, 12),
              Names: Name.slice(1),
              Image: Config.Image,
              Labels: Object.entries(Config.Labels ?? {})
                .map(([key, value]) => `${key}=${value}`)
                .join(","),
              State: State.Status,
              Status: State.Status === "running" ? "Up 1 second" : "Exited (0)",
            }),
          )
          .join("\n"),
      );
    if (verb === "run") {
      // Never an id an earlier container had: one made again is another.
      instances += 1;
      const id = `${instances}`.repeat(64).slice(0, 64);
      const made = inspectedFrom(
        argv,
        id,
        engine === "podman" ? world.podmanLogSize : undefined,
      );
      if (at(made.Name.slice(1)))
        return no(
          `Conflict. The container name "${made.Name}" is already in use`,
          125,
        );
      containers.set(id, made);
      for (const name of volumesOf(made)) world.volumes.add(name);
      return ok(`${id}\n`);
    }
    if (verb === "container" && second === "inspect") {
      const found = at(argv.at(-1));
      return found ? ok(JSON.stringify([found])) : no("No such container");
    }
    if (verb === "volume" && second === "ls")
      return ok(
        [...world.volumes].map((Name) => JSON.stringify({ Name })).join("\n"),
      );
    if (verb === "volume" && second === "rm") {
      const name = argv.at(-1) ?? "";
      if (!world.volumes.has(name)) return no(`no such volume: ${name}`);
      if ([...containers.values()].some((c) => volumesOf(c).includes(name)))
        return no(`remove ${name}: volume is in use - [${"a".repeat(64)}]`);
      world.volumes.delete(name);
      return ok(`${name}\n`);
    }
    if (verb === "start") return state(argv.at(-1), "running");
    if (verb === "stop") return state(argv.at(-1), "exited");
    if (verb === "rm") {
      const found = at(argv.at(-1));
      if (found) containers.delete(found.Id);
      return ok();
    }
    return ok();
  };
  return {
    run,
    calls,
    world,
    /** Changes what the engine says of one container. */
    change(name: string, edit: (container: Inspected) => void) {
      const found = at(name);
      if (!found) throw new Error(`no container ${name}`);
      edit(found);
    },
  };
}
