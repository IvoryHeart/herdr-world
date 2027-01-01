/**
 * A project's own tasks, read from files it already has (openspec
 * project-tasks): `package.json` scripts and `.vscode/tasks.json`. World
 * adds no task file and stores nothing: the service reads these files from
 * a room's folder on its host when a view asks, and every view shows the
 * same list. A file that is missing lists nothing; one that cannot be read
 * or parsed is a problem the list names, never a silent gap.
 */

export const PACKAGE_JSON = "package.json";
export const VSCODE_TASKS = ".vscode/tasks.json";

export type ProjectTaskSource = typeof PACKAGE_JSON | typeof VSCODE_TASKS;

export const PROJECT_TASK_SOURCES: readonly ProjectTaskSource[] = [
  PACKAGE_JSON,
  VSCODE_TASKS,
];

/** The lockfiles that name a project's package manager, first wins. */
export const PACKAGE_LOCKFILES = [
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
] as const;

type PackageManager = "bun" | "pnpm" | "yarn" | "npm";

export type ProjectTask = {
  /** Its name in its file: the script's key, the task's label. */
  name: string;
  from: ProjectTaskSource;
  /** The exact command World types in the new terminal, shown first. */
  command: string;
  /** VS Code's test group, or a script named test: offered first. */
  test?: true;
};

export type ProjectTaskProblem = { file: ProjectTaskSource; message: string };

export type ProjectTaskList = {
  tasks: ProjectTask[];
  problems: ProjectTaskProblem[];
};

/** One file as the service read it: absent, unreadable, or its text. */
export type ProjectTaskFile =
  | { state: "missing" }
  | { state: "unreadable"; message: string }
  | { state: "text"; text: string };

const MAX_TASKS = 200;
const MAX_NAME = 100;
const MAX_COMMAND = 2000;

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** @internal A package manager from the lockfile names present, else npm. */
export function packageManagerOf(present: readonly string[]): PackageManager {
  for (const [file, manager] of PACKAGE_LOCKFILES)
    if (present.includes(file)) return manager;
  return "npm";
}

/**
 * A word for a POSIX shell: bare when it is plain, else single-quoted. Task
 * commands run through `sh -c` (shared wrapper), whatever the terminal's
 * own shell is.
 * @internal
 */
export function shellWord(word: string): string {
  if (/^[A-Za-z0-9_@%+=:,./-]+$/u.test(word)) return word;
  return `'${word.split("'").join(`'\\''`)}'`;
}

/** A file's tasks, and why any it defines are not offered; or why it can't be read. */
type Parsed = { tasks: ProjectTask[]; refused: string[] } | string;

const MAX_REFUSED = 20;

function packageTasks(text: string, manager: PackageManager): Parsed {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return `It is not valid JSON: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (!isRow(parsed)) return "It is not a JSON object.";
  const scripts = parsed.scripts;
  if (scripts === undefined) return { tasks: [], refused: [] };
  if (!isRow(scripts)) return "Its scripts field is not an object.";
  const tasks: ProjectTask[] = [];
  for (const [name, body] of Object.entries(scripts)) {
    if (typeof body !== "string" || !name.trim()) continue;
    if (name.length > MAX_NAME) continue;
    tasks.push({
      name,
      from: PACKAGE_JSON,
      command: `${manager} run ${shellWord(name)}`,
      ...(name === "test" ? { test: true as const } : {}),
    });
  }
  return { tasks, refused: [] };
}

/** Just past the closing quote of the JSON string opening at `start`. */
function stringEnd(text: string, start: number): number {
  let end = start + 1;
  while (end < text.length && text[end] !== '"') {
    if (text[end] === "\\") end += 1;
    end += 1;
  }
  return end + 1;
}

/**
 * JSON with comments and trailing commas, as VS Code writes tasks.json:
 * comments, then trailing commas, are dropped outside strings only.
 * @internal
 */
export function parseJsonc(text: string): unknown {
  let bare = "";
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    if (char === '"') {
      const end = stringEnd(text, index);
      bare += text.slice(index, end);
      index = end;
    } else if (char === "/" && text[index + 1] === "/") {
      while (index < text.length && text[index] !== "\n") index += 1;
    } else if (char === "/" && text[index + 1] === "*") {
      const end = text.indexOf("*/", index + 2);
      index = end < 0 ? text.length : end + 2;
    } else {
      bare += char;
      index += 1;
    }
  }
  let out = "";
  index = 0;
  while (index < bare.length) {
    const char = bare[index]!;
    if (char === '"') {
      const end = stringEnd(bare, index);
      out += bare.slice(index, end);
      index = end;
      continue;
    }
    index += 1;
    if (char === ",") {
      let next = index;
      while (next < bare.length && /\s/u.test(bare[next]!)) next += 1;
      if (bare[next] === "}" || bare[next] === "]") continue;
    }
    out += char;
  }
  return JSON.parse(out);
}

const WORKSPACE_FOLDER = /\$\{workspaceFolder\}/gu;

/** A tasks.json value with ${workspaceFolder} as "."; null if it has another variable. */
function expand(value: string): string | null {
  const expanded = value.replace(WORKSPACE_FOLDER, ".");
  return /\$\{[^}]*\}/u.test(expanded) ? null : expanded;
}

function argText(arg: unknown): string | null {
  if (typeof arg === "string") return expand(arg);
  if (isRow(arg) && typeof arg.value === "string") return expand(arg.value);
  return null;
}

/**
 * The VS Code task fields that change how or where it runs. World runs a
 * task as its command in the project folder, or in `options.cwd`; a task
 * that needs any of these other fields is not offered, and the list says
 * why, so World never runs it some other way than VS Code would.
 */
const UNSUPPORTED_FIELDS = ["dependsOn", "linux", "osx"] as const;
const SUPPORTED_OPTIONS = ["cwd"];

/** Why World cannot run this task as VS Code would, or null. */
function unsupported(entry: Row): string | null {
  for (const field of UNSUPPORTED_FIELDS)
    if (entry[field] !== undefined) return `it sets ${field}`;
  const options = entry.options;
  if (options === undefined) return null;
  if (!isRow(options)) return "its options are not an object";
  for (const key of Object.keys(options))
    if (!SUPPORTED_OPTIONS.includes(key)) return `it sets options.${key}`;
  if (options.cwd !== undefined) {
    if (typeof options.cwd !== "string") return "its options.cwd is not text";
    if (expand(options.cwd) === null)
      return "its options.cwd uses a variable other than ${workspaceFolder}";
    // World writes ${workspaceFolder} as "." and changes to options.cwd
    // first, so a workspace-root path in the command would point inside
    // that folder instead; refuse rather than run another script.
    if (taskFolder(entry) !== null && usesWorkspaceFolder(entry))
      return "it uses ${workspaceFolder} in its command with options.cwd set to another folder";
  }
  return null;
}

/** Whether the task's command or arguments name ${workspaceFolder}. */
function usesWorkspaceFolder(entry: Row): boolean {
  const texts = [
    entry.command,
    ...(Array.isArray(entry.args) ? entry.args : []).map((arg) =>
      isRow(arg) ? arg.value : arg,
    ),
  ];
  return texts.some(
    (text) => typeof text === "string" && text.includes("${workspaceFolder}"),
  );
}

/** The task's options.cwd when it is a folder other than the project's, or null. */
function taskFolder(entry: Row): string | null {
  const options = isRow(entry.options) ? entry.options : {};
  const cwd = typeof options.cwd === "string" ? expand(options.cwd) : null;
  if (!cwd || cwd === "." || cwd === "./") return null;
  return cwd;
}

/**
 * The command in the task's folder: `cd` to its `options.cwd` first when it
 * has one, so every part of a shell task's command runs there, and the run
 * fails if that folder is missing.
 */
function inFolder(entry: Row, command: string): string {
  const cwd = taskFolder(entry);
  return cwd === null ? command : `cd ${shellWord(cwd)} || exit; ${command}`;
}

function vscodeTasks(text: string): Parsed {
  let parsed: unknown;
  try {
    parsed = parseJsonc(text);
  } catch (error) {
    return `It is not valid JSON: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (!isRow(parsed)) return "It is not a JSON object.";
  const list = parsed.tasks;
  if (list === undefined) return { tasks: [], refused: [] };
  if (!Array.isArray(list)) return "Its tasks field is not a list.";
  const tasks: ProjectTask[] = [];
  const refused: string[] = [];
  for (const entry of list) {
    if (!isRow(entry)) continue;
    const type = entry.type ?? "shell";
    if (type !== "shell" && type !== "process") continue;
    const name =
      typeof entry.label === "string" && entry.label.trim()
        ? entry.label.trim()
        : null;
    if (!name || name.length > MAX_NAME) continue;
    const why = unsupported(entry);
    if (why) {
      refused.push(
        `World does not offer “${name}”: ${why}, which World cannot run as VS Code would.`,
      );
      continue;
    }
    const base =
      typeof entry.command === "string" ? expand(entry.command) : null;
    if (!base) continue;
    const rawArgs = Array.isArray(entry.args) ? entry.args : [];
    const args = rawArgs.map(argText);
    if (args.some((arg) => arg === null)) continue;
    // A shell task's command is shell text already; a process task's is one
    // program, so it and every argument are quoted.
    const command =
      type === "shell"
        ? [base, ...(args as string[]).map(shellWord)].join(" ")
        : [base, ...(args as string[])].map(shellWord).join(" ");
    const group = entry.group;
    const test =
      group === "test" || (isRow(group) && group.kind === "test")
        ? ({ test: true } as const)
        : {};
    tasks.push({
      name,
      from: VSCODE_TASKS,
      command: inFolder(entry, command),
      ...test,
    });
  }
  return { tasks, refused };
}

/**
 * The tasks of one project folder, from what the service read of its two
 * task files and which lockfiles it has. Test tasks come first, then each
 * file's own order; a name repeated in one file keeps its first entry.
 */
export function projectTasks(input: {
  packageJson: ProjectTaskFile;
  vscodeTasks: ProjectTaskFile;
  lockfiles: readonly string[];
}): ProjectTaskList {
  const tasks: ProjectTask[] = [];
  const problems: ProjectTaskProblem[] = [];
  const read = (
    file: ProjectTaskSource,
    source: ProjectTaskFile,
    parse: (text: string) => Parsed,
  ) => {
    if (source.state === "missing") return;
    if (source.state === "unreadable") {
      problems.push({
        file,
        message: `World could not read it: ${source.message}`,
      });
      return;
    }
    const result = parse(source.text);
    if (typeof result === "string") {
      problems.push({ file, message: result });
      return;
    }
    for (const message of result.refused.slice(0, MAX_REFUSED))
      problems.push({ file, message });
    const seen = new Set<string>();
    for (const task of result.tasks) {
      if (seen.has(task.name) || task.command.length > MAX_COMMAND) continue;
      seen.add(task.name);
      tasks.push(task);
    }
  };
  read(PACKAGE_JSON, input.packageJson, (text) =>
    packageTasks(text, packageManagerOf(input.lockfiles)),
  );
  read(VSCODE_TASKS, input.vscodeTasks, vscodeTasks);
  const ordered = [
    ...tasks.filter((task) => task.test),
    ...tasks.filter((task) => !task.test),
  ];
  return { tasks: ordered.slice(0, MAX_TASKS), problems };
}

/** One task of a list by its file and name. */
export function findProjectTask(
  list: ProjectTaskList,
  from: string,
  name: string,
): ProjectTask | undefined {
  return list.tasks.find((task) => task.from === from && task.name === name);
}
