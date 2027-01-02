/** Runtime kinds are registered descriptive values; abilities admit behaviour. */
export type RuntimeKind = string;
const RUNTIME_ABILITIES = [
  "screen",
  "conversation",
  "input",
  "resize",
  "start",
  "stop",
  "move",
  "rename",
  "hostFiles",
  "metadata",
  "sharedLayout",
  "terminalSeat",
  "focusedTopology",
  "review",
  "resume",
  "message",
  "answer",
  "interrupt",
] as const;
export type RuntimeAbility = (typeof RUNTIME_ABILITIES)[number];
export type RuntimeDescriptor = {
  kind: RuntimeKind;
  label: string;
  level: "Watch" | "Read" | "Talk" | "Drive";
  abilities: readonly RuntimeAbility[];
  watchingOnly?: string;
  bands?: readonly ("Watch" | "Read" | "Talk" | "Drive")[];
  unavailable?: Partial<Record<RuntimeAbility, string>>;
};

const descriptors = new Map<string, RuntimeDescriptor>();
export function registerRuntimeDescriptor(descriptor: RuntimeDescriptor): void {
  if (
    !/^[a-z][a-z0-9-]{0,63}$/.test(descriptor.kind) ||
    descriptors.has(descriptor.kind)
  )
    throw new Error("invalid or duplicate runtime kind");
  const bands: ("Watch" | "Read" | "Talk" | "Drive")[] = ["Watch"];
  const has = (ability: RuntimeAbility) =>
    descriptor.abilities.includes(ability);
  if (has("screen") || has("conversation")) bands.push("Read");
  if (has("message") || has("answer") || has("interrupt")) bands.push("Talk");
  if (has("start") || has("stop") || has("input") || has("resize"))
    bands.push("Drive");
  const unavailable = Object.fromEntries(
    RUNTIME_ABILITIES.filter((ability) => !has(ability)).map((ability) => [
      ability,
      descriptor.watchingOnly ?? "This provider does not offer this ability.",
    ]),
  );
  descriptors.set(
    descriptor.kind,
    Object.freeze({
      ...descriptor,
      bands,
      unavailable,
      abilities: Object.freeze([...descriptor.abilities]),
    }),
  );
}
registerRuntimeDescriptor({
  kind: "herdr",
  label: "Herdr TUI",
  level: "Drive",
  abilities: [
    "screen",
    "conversation",
    "input",
    "resize",
    "start",
    "stop",
    "move",
    "rename",
    "hostFiles",
    "metadata",
    "focusedTopology",
    "review",
    "resume",
    "message",
    "answer",
    "interrupt",
  ],
});
registerRuntimeDescriptor({
  kind: "herdr-core",
  label: "herdr-core",
  level: "Drive",
  abilities: [
    "screen",
    "conversation",
    "input",
    "resize",
    "start",
    "stop",
    "move",
    "rename",
    "hostFiles",
    "metadata",
    "sharedLayout",
    "terminalSeat",
    "review",
    "resume",
    "message",
    "answer",
    "interrupt",
  ],
});
registerRuntimeDescriptor({
  kind: "tmux",
  label: "tmux",
  level: "Read",
  abilities: ["screen"],
  watchingOnly: "Watching only",
});

/** Undefined is the legacy Herdr wire/profile encoding, never an unknown kind. */
export function runtimeDescriptor(
  kind: RuntimeKind | RuntimeDescriptor | undefined,
): RuntimeDescriptor | undefined {
  if (typeof kind === "object") return kind;
  return descriptors.get(kind ?? "herdr");
}
export function runtimeHas(
  kind: RuntimeKind | RuntimeDescriptor | undefined,
  ability: RuntimeAbility,
): boolean {
  return runtimeDescriptor(kind)?.abilities.includes(ability) === true;
}

/** Data from the service's registered provider, including kinds newer than a browser. */
export function parseRuntimeSupport(
  value: unknown,
): RuntimeDescriptor | undefined {
  if (!value || typeof value !== "object") return undefined;
  const row = value as RuntimeDescriptor;
  if (
    typeof row.kind !== "string" ||
    !/^[a-z][a-z0-9-]{0,63}$/.test(row.kind) ||
    typeof row.label !== "string" ||
    row.label.length > 100 ||
    !["Watch", "Read", "Talk", "Drive"].includes(row.level) ||
    !Array.isArray(row.abilities)
  )
    return undefined;
  return {
    ...row,
    abilities: row.abilities.filter((ability) =>
      RUNTIME_ABILITIES.includes(ability),
    ),
  };
}
export function registeredRuntime(kind: unknown): kind is RuntimeKind {
  return typeof kind === "string" && descriptors.has(kind);
}
