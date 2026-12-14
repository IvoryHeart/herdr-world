/**
 * A fake Docker for container tests (openspec share-world, D11): it keeps
 * the containers World runs and answers `info`, `image inspect`, `ps`, `run`,
 * `container inspect`, `start`, `stop` and `rm` the way Docker's command line
 * prints them. `inspect` is worked out from the `run` argv, so a test can
 * change one thing (`change`) and see it noticed.
 */
import type { EngineRun } from "../engines";

type Inspected = {
  Id: string;
  Name: string;
  State: { Status: string };
  Config: Record<string, unknown>;
  HostConfig: Record<string, unknown>;
  NetworkSettings: Record<string, unknown>;
  Mounts: Record<string, unknown>[];
};

/** Every value of one option in a `run` argv, as `--name=value`. */
const optionsOf = (argv: readonly string[], name: string) =>
  argv
    .filter((arg) => arg.startsWith(`--${name}=`))
    .map((arg) => arg.slice(name.length + 3));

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

/** What `docker container inspect` prints for a container made by `argv`. */
export function inspectedFrom(argv: readonly string[], id: string): Inspected {
  const one = (name: string) => optionsOf(argv, name)[0] ?? "";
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
      Env: [...optionsOf(argv, "env"), "PATH=/usr/local/bin:/usr/bin:/bin"],
      Labels: pairs(optionsOf(argv, "label")),
      Entrypoint: ["/usr/local/bin/pair-box-entrypoint"],
    },
    HostConfig: {
      Binds: null,
      LogConfig: {
        Type: one("log-driver"),
        Config: pairs(optionsOf(argv, "log-opt")),
      },
      NetworkMode: network,
      PortBindings: {},
      RestartPolicy: { Name: "no", MaximumRetryCount: 0 },
      CapAdd: null,
      CapDrop: optionsOf(argv, "cap-drop"),
      Devices: [],
      DeviceRequests: null,
      GroupAdd: null,
      Init: argv.includes("--init"),
      IpcMode: one("ipc"),
      PidMode: "",
      Privileged: false,
      PublishAllPorts: false,
      ReadonlyRootfs: argv.includes("--read-only"),
      SecurityOpt: optionsOf(argv, "security-opt"),
      Tmpfs: pairs(optionsOf(argv, "tmpfs"), ":"),
      UTSMode: "",
      UsernsMode: "",
      Memory: megabytes(one("memory")),
      MemorySwap: megabytes(one("memory-swap")),
      NanoCpus: Number(one("cpus")) * 1e9,
      PidsLimit: Number(one("pids-limit")),
      MaskedPaths: ["/proc/kcore"],
    },
    NetworkSettings: { Networks: { [network]: {} } },
    Mounts: optionsOf(argv, "mount").map(mountOf),
  };
}

const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const no = (stderr: string, code = 1) => ({ code, stdout: "", stderr });

export function fakeDocker() {
  const containers = new Map<string, Inspected>();
  const calls: string[][] = [];
  const world = {
    /** Whether the pair-box image is there. */
    image: true,
    /** Whether the daemon answers. */
    up: true,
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
    if (argv[0] !== "docker")
      throw Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" });
    if (!world.up) return no("Cannot connect to the Docker daemon");
    const [, verb, second] = argv;
    if (verb === "info")
      return ok(
        JSON.stringify({ ServerVersion: "29.0.0", SecurityOptions: [] }),
      );
    if (verb === "image")
      return world.image ? ok("[{}]") : no("Error: No such image");
    if (verb === "ps")
      return ok(
        [...containers.values()]
          .map(({ Id, Name, Config, State }) =>
            JSON.stringify({
              ID: Id.slice(0, 12),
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
      const id = `${containers.size + 1}`.repeat(64);
      const made = inspectedFrom(argv, id);
      if (at(made.Name.slice(1)))
        return no(
          `Conflict. The container name "${made.Name}" is already in use`,
          125,
        );
      containers.set(id, made);
      return ok(`${id}\n`);
    }
    if (verb === "container" && second === "inspect") {
      const found = at(argv.at(-1));
      return found ? ok(JSON.stringify([found])) : no("No such container");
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
