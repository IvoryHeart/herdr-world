import { parseCommandArgs, UsageError } from "./command";

/** Grammar additions for the desktop reader; execution stays in World. */
export function parseAppViewArgs(word: string, args: string[]) {
  const sub = args[0],
    rest = args.slice(1);
  const parsed = (
    list: string[],
    options: Record<string, { type: "string" | "boolean" }>,
    count: number,
  ) =>
    parseCommandArgs(
      list,
      { json: { type: "boolean" }, connection: { type: "string" }, ...options },
      count,
    ) as { values: Record<string, unknown>; positionals: string[] };
  const need = (value: string | undefined, what: string) => {
    if (!value) throw new UsageError(`missing ${what}`);
    return value;
  };
  const base = (values: Record<string, unknown>) =>
    typeof values.connection === "string"
      ? { connection: values.connection }
      : {};
  if (word === "board") {
    const { values } = parsed(rest, {}, 0);
    return { command: "board show", params: {}, json: values.json as boolean };
  }
  switch (word) {
    case "agent":
    case "pane": {
      if (sub !== "move")
        throw new UsageError(`use ${word} move TARGET DESTINATION`);
      const { values, positionals } = parsed(
        rest,
        {
          "allow-close-room": { type: "boolean" },
          "expected-room": { type: "string" },
        },
        2,
      );
      return {
        command: `${word} move`,
        params: {
          ...base(values),
          target: need(positionals[0], "target"),
          destination: need(positionals[1], "destination room"),
          allow_close_room: values["allow-close-room"] === true,
          ...(values["expected-room"]
            ? { expected_room: values["expected-room"] }
            : {}),
        },
        json: values.json as boolean,
      };
    }
    case "ls": {
      const { values } = parsed(
        args,
        { after: { type: "string" }, "wait-ms": { type: "string" } },
        0,
      );
      if (values["wait-ms"] !== undefined && values.after === undefined)
        throw new UsageError("--wait-ms requires --after REVISION");
      return {
        command: "ls",
        params: {
          ...base(values),
          ...(values.after !== undefined
            ? { after: Number(values.after) }
            : {}),
          ...(values["wait-ms"] !== undefined
            ? { wait_ms: Number(values["wait-ms"]) }
            : {}),
        },
        json: values.json as boolean,
      };
    }
    default:
      throw new UsageError("Unknown app view command");
  }
}
