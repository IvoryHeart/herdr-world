export type ShortcutPlatform = "mac" | "windows" | "linux";
export const SHORTCUT_PLATFORMS: Record<ShortcutPlatform, string> = {
  mac: "macOS / iOS",
  windows: "Windows",
  linux: "Linux / Android",
};

export function detectShortcutPlatform(
  nav: {
    platform?: string;
    userAgent?: string;
    userAgentData?: { platform?: string };
  } = typeof navigator === "undefined" ? {} : navigator,
): ShortcutPlatform {
  const platform = `${nav.userAgentData?.platform ?? ""} ${nav.platform ?? ""} ${nav.userAgent ?? ""}`;
  if (/Mac|iPhone|iPad|iPod/i.test(platform)) return "mac";
  if (/Win/i.test(platform)) return "windows";
  return "linux";
}

const base = {
  // Ctrl+K is the command box's key, but in a terminal or text field it stays
  // a shell and editor key (kill line); Ctrl+Alt+K opens the box from there.
  "command.menu": ["Ctrl+K", "Ctrl+Alt+K"],
  "shortcuts.show": ["Ctrl+Alt+Shift+K"],
  "sidebar.toggle": ["Ctrl+Alt+B"],
  "inspector.toggle": ["Ctrl+Alt+Shift+B"],
  "inspector.expand": ["Ctrl+Alt+Shift+Enter"],
  "annotations.toggle": ["Ctrl+Alt+A"],
  "assistant.toggle": ["Ctrl+Alt+Shift+A"],
  "zen.toggle": ["Ctrl+Alt+Z"],
  "panes.recent": ["Ctrl+Alt+J"],
  "plugin.herdrFloat.toggle": ["Ctrl+Alt+F"],
  "panes.search": ["Alt+K"],
  "view.search": ["Slash", "Ctrl+F"],
  "tab.create": ["Ctrl+Alt+T"],
  "tab.close": ["Ctrl+Alt+W"],
  "tab.previous": ["Alt+Shift+ArrowLeft"],
  "tab.next": ["Alt+Shift+ArrowRight"],
  "pane.left": ["Ctrl+Shift+ArrowLeft"],
  "pane.right": ["Ctrl+Shift+ArrowRight"],
  "pane.up": ["Ctrl+Shift+ArrowUp"],
  "pane.down": ["Ctrl+Shift+ArrowDown"],
  "pane.moveLeft": ["Ctrl+Alt+Shift+ArrowLeft"],
  "pane.moveRight": ["Ctrl+Alt+Shift+ArrowRight"],
  "pane.moveUp": ["Ctrl+Alt+Shift+ArrowUp"],
  "pane.moveDown": ["Ctrl+Alt+Shift+ArrowDown"],
  "pane.splitRight": ["Ctrl+Alt+D"],
  "pane.splitDown": ["Ctrl+Alt+Shift+D"],
  "pane.zoom": ["Ctrl+Alt+Enter"],
  "arrangement.single": [],
  "arrangement.cascade": [],
  "arrangement.columns": [],
  "arrangement.rows": [],
  "arrangement.grid": [],
  "arrangement.restore": [],
  "window.fitRight": [],
  "window.fitLeft": [],
  "pane.chat": ["Ctrl+Alt+M"],
  "workspaces.open": ["Ctrl+Alt+O"],
  "files.toggle": ["Ctrl+Alt+E"],
  "diff.toggle": ["Ctrl+Alt+G"],
  "terminal.focus": ["Ctrl+Backquote"],
  "terminal.history": ["Ctrl+Alt+H"],
  "terminal.pageUp": ["PageUp"],
  "terminal.pageDown": ["PageDown"],
  "terminal.halfPageUp": ["Alt+PageUp"],
  "terminal.halfPageDown": ["Alt+PageDown"],
  "terminal.multiline": ["Shift+Enter"],
  "terminal.altEnter": ["Alt+Enter"],
  "terminal.ctrlEnter": ["Ctrl+Enter"],
  "terminal.lineStart": ["Ctrl+A"],
  "terminal.lineEnd": ["Ctrl+E"],
  "terminal.deleteToStart": ["Ctrl+U"],
  "terminal.copy": ["Ctrl+Shift+C", "Ctrl+Insert"],
  "terminal.paste": ["Ctrl+V", "Ctrl+Shift+V"],
  "terminal.link": ["Ctrl+Click"],
  "preview.search": ["Ctrl+F"],
  "preview.selectAll": ["Ctrl+A"],
  "composer.send": ["Ctrl+Enter"],
  "annotation.submit": ["Ctrl+Enter"],
  "annotations.copy": ["Ctrl+Shift+C"],
  "annotations.prefill": ["Ctrl+Enter"],
  // Town has no text entry: its keys are plain letters, ignored while typing.
  "town.next": ["N"],
  "town.previous": ["Shift+N"],
  // Find, then act (spatial/play/): what a find key goes to is selected, and
  // each act key is a button on the selection's card. Town and the World view
  // share them.
  "play.finished": ["Comma"],
  "play.quiet": ["Period"],
  "play.busy": ["B"],
  "play.letters": ["F"],
  "play.answer": ["A"],
  "play.chat": ["Enter"],
  "play.terminal": ["T"],
  "play.move": ["M"],
  "play.newAgent": ["C"],
  "play.details": ["I"],
  "play.done": ["E"],
  "play.team": ["U"],
  "play.bin": ["Delete"],
  "play.help": ["Question"],
  // Go: G, then a letter (two steps, one after the other).
  "go.center": ["H"],
  "go.apartments": ["G A"],
  "go.library": ["G L"],
  "go.postOffice": ["G P"],
  "go.observatory": ["G O"],
  "go.warehouse": ["G W"],
  "go.university": ["G U"],
  "go.shipyard": ["G S"],
  "go.townMaster": ["G M"],
  // The World view's camera keys, plain too.
  "stage.turnLeft": ["Shift+ArrowLeft"],
  "stage.turnRight": ["Shift+ArrowRight"],
  "stage.zoomIn": ["Equal", "Plus"],
  "stage.zoomOut": ["Minus"],
  "stage.all": ["0"],
  "stage.roofs": ["R"],
  "stage.down": ["V"],
  "stage.lens": ["L"],
  "stage.lensPrevious": ["Shift+L"],
  // A per-host building's sections (towns-per-host D2), while it is open.
  "town.sectionPrevious": ["BracketLeft"],
  "town.sectionNext": ["BracketRight"],
};
export type ShortcutNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type ShortcutId =
  | keyof typeof base
  | `tab.${ShortcutNumber}`
  | `command.${ShortcutNumber}`
  | `stage.island${ShortcutNumber}`
  | `play.number${ShortcutNumber}`
  | `play.assign${ShortcutNumber}`;
export type ShortcutBindings = Record<ShortcutId, string[]>;
export const SHORTCUT_NUMBERS: ShortcutNumber[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const SHORTCUT_IDS: ShortcutId[] = [
  ...(Object.keys(base) as (keyof typeof base)[]),
  ...SHORTCUT_NUMBERS.flatMap((n): ShortcutId[] => [
    `tab.${n}`,
    `command.${n}`,
    `stage.island${n}`,
    `play.number${n}`,
    `play.assign${n}`,
  ]),
];

export function defaultShortcutBindings(
  platform: ShortcutPlatform,
): ShortcutBindings {
  const bindings = Object.fromEntries(
    Object.entries(base).map(([id, keys]) => [id, [...keys]]),
  ) as ShortcutBindings;
  for (const n of SHORTCUT_NUMBERS) {
    bindings[`tab.${n}`] = [`${platform === "mac" ? "Ctrl" : "Ctrl+Alt"}+${n}`];
    bindings[`command.${n}`] = [`Alt+${n}`];
    bindings[`stage.island${n}`] = [`G ${n}`];
    bindings[`play.number${n}`] = [`${n}`];
    bindings[`play.assign${n}`] = [`Shift+${n}`];
  }
  // Linux desktops commonly reserve Ctrl+Alt+T and Ctrl+Alt+D globally.
  if (platform === "linux")
    Object.assign(bindings, {
      "tab.create": ["Ctrl+Alt+Shift+T"],
      "pane.splitRight": ["Ctrl+Alt+Shift+D"],
      "pane.splitDown": ["Ctrl+Alt+Shift+S"],
    });
  if (platform === "windows") bindings["terminal.paste"] = ["Ctrl+V"];
  if (platform === "mac")
    Object.assign(bindings, {
      // Cmd+K stays with a terminal or text field; Cmd+Option+K opens it there.
      "command.menu": ["Meta+K", "Alt+Meta+K"],
      "shortcuts.show": ["Meta+Shift+K"],
      "sidebar.toggle": ["Meta+B"],
      "inspector.toggle": ["Meta+Shift+B"],
      "inspector.expand": ["Alt+Meta+Enter"],
      "annotations.toggle": ["Alt+Meta+A"],
      "assistant.toggle": ["Alt+Meta+Shift+A"],
      "zen.toggle": ["Meta+Shift+Z"],
      "panes.recent": ["Ctrl+Tab", "Ctrl+Shift+Tab"],
      // Meta+F is the system Find shortcut on macOS; use the Ctrl+Meta
      // chord already used for pane.left/right/up/down instead.
      "plugin.herdrFloat.toggle": ["Ctrl+Meta+F"],
      "tab.create": ["Meta+T"],
      "tab.close": ["Meta+W"],
      "tab.previous": ["Alt+Meta+ArrowLeft"],
      "tab.next": ["Alt+Meta+ArrowRight"],
      "pane.left": ["Ctrl+Meta+ArrowLeft"],
      "pane.right": ["Ctrl+Meta+ArrowRight"],
      "pane.up": ["Ctrl+Meta+ArrowUp"],
      "pane.down": ["Ctrl+Meta+ArrowDown"],
      "pane.moveLeft": ["Ctrl+Meta+Shift+ArrowLeft"],
      "pane.moveRight": ["Ctrl+Meta+Shift+ArrowRight"],
      "pane.moveUp": ["Ctrl+Meta+Shift+ArrowUp"],
      "pane.moveDown": ["Ctrl+Meta+Shift+ArrowDown"],
      "pane.splitRight": ["Meta+D"],
      "pane.splitDown": ["Meta+Shift+D"],
      "pane.zoom": ["Meta+Shift+Enter"],
      "pane.chat": ["Ctrl+Meta+M"],
      "workspaces.open": ["Ctrl+Shift+W"],
      "files.toggle": ["Meta+Shift+E"],
      "diff.toggle": ["Ctrl+Shift+G"],
      "terminal.history": ["Meta+Shift+H"],
      "terminal.lineStart": ["Meta+ArrowLeft", "Meta+ArrowUp"],
      "terminal.lineEnd": ["Meta+ArrowRight", "Meta+ArrowDown"],
      "terminal.deleteToStart": ["Meta+Backspace"],
      "terminal.copy": ["Meta+C"],
      "terminal.paste": ["Meta+V"],
      "terminal.link": ["Meta+Click"],
      // A Mac's delete key is Backspace; its forward delete, Delete.
      "play.bin": ["Backspace", "Delete"],
      "preview.search": ["Meta+F"],
      "view.search": ["Slash", "Meta+F"],
      "preview.selectAll": ["Meta+A"],
      "composer.send": ["Meta+Enter"],
      "annotation.submit": ["Meta+Enter"],
      "annotations.copy": ["Meta+Shift+C"],
      "annotations.prefill": ["Meta+Enter"],
    });
  return bindings;
}

/** The card's keys where its buttons sit: QWE, ASD and ZXC (an option). */
export const GRID_SHORTCUTS = {
  "play.answer": ["Q"],
  "play.chat": ["W", "Enter"],
  "play.terminal": ["E"],
  "play.move": ["A"],
  "play.newAgent": ["S"],
  "play.details": ["D"],
  "play.done": ["Z"],
  "play.team": ["X"],
  "play.bin": ["C", "Delete"],
} satisfies Partial<ShortcutBindings>;

const modifiers = ["Ctrl", "Alt", "Meta", "Shift"] as const;
const modifierAliases: Record<string, string> = {
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Alt",
  option: "Alt",
  meta: "Meta",
  cmd: "Meta",
  command: "Meta",
  win: "Meta",
  super: "Meta",
  shift: "Shift",
};
const namedKeys = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Backspace",
  "Delete",
  "Enter",
  "Tab",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  "Insert",
  "Space",
  "Click",
  "Minus",
  "Equal",
  "BracketLeft",
  "BracketRight",
  "Backslash",
  "Semicolon",
  "Quote",
  "Comma",
  "Period",
  "Slash",
  "Backquote",
  // The characters, wherever a layout puts them.
  "Question",
  "Plus",
];

/** A key's older spelling on a US layout, for bindings saved with it. */
const RESPELLED: Record<string, string> = {
  "Shift+Slash": "Question",
  "Shift+Equal": "Plus",
};

/**
 * One key press (`Ctrl+Alt+K`), or two plain ones in turn (`G A`): the steps
 * of a two-step key are separated by a space.
 */
export function normalizeShortcut(value: string): string | null {
  const steps = value
    .trim()
    .replace(/\s*\+\s*/g, "+")
    .split(/\s+/);
  if (steps.length > 2) return null;
  const normalized = steps.map(normalizeStep);
  return normalized.includes(null) ? null : normalized.join(" ");
}

function normalizeStep(value: string): string | null {
  const parts = value
    .trim()
    .split("+")
    .map((part) => part.trim());
  const key = parts.pop() ?? "";
  const mods = parts.map((part) => modifierAliases[part.toLowerCase()]);
  if (mods.some((mod) => !mod) || new Set(mods).size !== mods.length)
    return null;
  const normalized =
    /^[a-z0-9]$/i.test(key) || /^F([1-9]|1[0-9]|2[0-4])$/i.test(key)
      ? key.toUpperCase()
      : namedKeys.find((name) => name.toLowerCase() === key.toLowerCase());
  if (!normalized) return null;
  const step = [
    ...modifiers.filter((mod) => mods.includes(mod)),
    normalized,
  ].join("+");
  return RESPELLED[step] ?? step;
}

const keySymbols: Record<string, string> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
  Question: "?",
  Plus: "+",
};

const symbolKeys = new Map(
  Object.entries(keySymbols).map(([name, symbol]) => [symbol, name]),
);

export type ShortcutEvent = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey"
> &
  Partial<
    Pick<
      KeyboardEvent,
      "code" | "isComposing" | "keyCode" | "type" | "getModifierState"
    >
  >;
export function shortcutFromEvent(event: ShortcutEvent): string | null {
  if (event.isComposing || event.keyCode === 229) return null;
  if (event.type && !["keydown", "keyup"].includes(event.type)) return null;
  // Chromium on Windows AltGr layouts reports AltGraph for plain Ctrl+Alt, so
  // only treat AltGraph as text input when it yields an alternate character
  // (AltGr+2 → "@"), not for named keys or code-matching letters (Ctrl+Alt+K).
  if (event.getModifierState?.("AltGraph")) {
    const codeKey =
      event.code && /^(Key[A-Z]|Digit[0-9])$/.test(event.code)
        ? event.code.replace(/^(Key|Digit)/, "")
        : null;
    if (
      event.key.length === 1 &&
      codeKey !== null &&
      event.key.toUpperCase() !== codeKey
    )
      return null;
  }
  // A punctuation key typed without Ctrl, Alt or Meta is the character it
  // types, wherever the layout puts it: "/" is Shift+7 on a German keyboard,
  // whose physical Slash key types "-".
  if (!event.ctrlKey && !event.altKey && !event.metaKey) {
    const symbol = symbolKeys.get(event.key);
    if (symbol) return symbol;
    // So is a letter: A is where the layout has it (AZERTY's is a US Q). A
    // layout without Latin letters keeps the key's place.
    if (/^[a-z]$/i.test(event.key))
      return normalizeShortcut(`${event.shiftKey ? "Shift+" : ""}${event.key}`);
  }
  let key = event.key;
  // Modifier-produced characters (Option+1, Shift+2) still address the same key.
  if (event.code && /^(Key[A-Z]|Digit[0-9])$/.test(event.code))
    key = event.code.replace(/^(Key|Digit)/, "");
  else if (event.code === "NumpadEnter") key = "Enter";
  else if (event.code && namedKeys.includes(event.code)) key = event.code;
  if (key === " ") key = "Space";
  return normalizeShortcut(
    [
      event.ctrlKey ? "Ctrl" : "",
      event.altKey ? "Alt" : "",
      event.metaKey ? "Meta" : "",
      event.shiftKey ? "Shift" : "",
      key,
    ]
      .filter(Boolean)
      .join("+"),
  );
}

/**
 * Whether a binding is safe where text is typed: it has Alt, so it is not a
 * shell or editor key such as Ctrl+K, Ctrl+Shift+K or Cmd+K.
 */
export function shortcutLeavesTyping(binding: string) {
  return /(^|\+)Alt\+/.test(binding);
}

export function matchesShortcut(
  event: ShortcutEvent,
  id: ShortcutId,
  bindings: ShortcutBindings,
): boolean {
  const key = shortcutFromEvent(event);
  return key !== null && bindings[id].includes(key);
}

/** A two-step key's first step, or null for a key pressed at once. */
export function shortcutLeader(binding: string): string | null {
  const [leader, then] = binding.split(" ");
  return then ? leader! : null;
}

/** What a two-step key does once its first step was pressed. */
export function matchesShortcutAfter(
  leader: string,
  event: ShortcutEvent,
  id: ShortcutId,
  bindings: ShortcutBindings,
): boolean {
  const key = shortcutFromEvent(event);
  return key !== null && bindings[id].includes(`${leader} ${key}`);
}

export function formatShortcut(
  binding: string,
  platform: ShortcutPlatform,
): string {
  if (shortcutLeader(binding))
    return binding
      .split(" ")
      .map((step) => formatShortcut(step, platform))
      .join(" ");
  return binding
    .split("+")
    .map(
      (part) =>
        keySymbols[part] ??
        (part === "Meta"
          ? platform === "mac"
            ? "Cmd"
            : platform === "windows"
              ? "Win"
              : "Super"
          : part === "Alt" && platform === "mac"
            ? "Option"
            : part.replace("Arrow", "")),
    )
    .join("+");
}

export function shortcutScope(id: ShortcutId): string {
  // The spatial views' keys (Town, the World view): plain, never while typing.
  if (/^(town|stage|play|go)\./.test(id)) return "town";
  if (id.startsWith("command.") && id !== "command.menu") return "command";
  if (
    id === "terminal.focus" ||
    id === "terminal.history" ||
    id === "annotations.toggle"
  )
    return "global";
  if (/^(terminal|preview|composer|annotation|annotations|view)\./.test(id))
    return id.split(".")[0];
  return "global";
}

export function shortcutConflicts(
  id: ShortcutId,
  keys: string[],
  bindings: ShortcutBindings,
): ShortcutId[] {
  const scope = shortcutScope(id);
  return SHORTCUT_IDS.filter((other) => {
    if (other === id) return false;
    const otherScope = shortcutScope(other);
    // The command popover suspends workspace shortcuts; its own toggle remains active.
    if (scope === "command" || otherScope === "command") {
      if (
        scope !== otherScope &&
        id !== "command.menu" &&
        other !== "command.menu"
      )
        return false;
    } else if (
      scope !== otherScope &&
      scope !== "global" &&
      otherScope !== "global"
    )
      return false;
    return keys.some((key) =>
      bindings[other].some((theirs) => shortcutsClash(key, theirs)),
    );
  });
}

/** The same key, or one that is the other's first step. */
function shortcutsClash(a: string, b: string) {
  return a === b || shortcutLeader(a) === b || shortcutLeader(b) === a;
}

export function validateShortcutKeys(id: ShortcutId, keys: unknown): string[] {
  if (!Array.isArray(keys) || keys.length > 3)
    throw new Error("Use up to three shortcuts per action.");
  const normalized = keys.map((key) =>
    typeof key === "string" ? normalizeShortcut(key) : null,
  );
  if (normalized.some((key) => !key))
    throw new Error(
      "Use a key combination such as Ctrl+Alt+K. Escape is reserved for dismissal.",
    );
  const result = [...new Set(normalized as string[])];
  for (const key of result) {
    if (
      shortcutLeader(key) &&
      (shortcutScope(id) !== "town" || /\+|Enter|Delete|Backspace/.test(key))
    )
      throw new Error(
        "Two-step keys are two plain keys, for actions in Town and the World view only.",
      );
    if ((id === "terminal.link") !== key.endsWith("Click"))
      throw new Error(
        "Use a modified Click for terminal links and keyboard keys for other actions.",
      );
    // View search acts only outside terminals and text fields, so a plain
    // key such as "/" leaves typing available. Town's keys work only in Town,
    // never while typing, so they may be plain letters, as Desk's J and K are.
    if (
      id !== "view.search" &&
      shortcutScope(id) !== "town" &&
      !/^(Ctrl|Alt|Meta)\+/.test(key) &&
      !/^(Shift\+)?(F\d+|PageUp|PageDown|Home|End|Insert|Delete|Enter|Backspace|Arrow\w+)$/.test(
        key,
      )
    ) {
      throw new Error(
        "Add Ctrl, Alt, or Cmd/Win to printable keys so typing remains available.",
      );
    }
    if (key.endsWith("Click") && !key.includes("+"))
      throw new Error("Choose a modifier for clicking links.");
    if (
      shortcutScope(id) === "global" &&
      !key.includes("+") &&
      !/^F\d+$/.test(key)
    )
      throw new Error("Global shortcuts need a modifier or a function key.");
  }
  return result;
}

export function shortcutWarning(keys: string[]): string | null {
  if (
    keys.some(
      (key) =>
        /^(Meta|Ctrl)\+(?:Shift\+)?(?:T|W|N|L|R|P|D|[1-9]|Tab)$/.test(key) ||
        /^(?:Alt\+F4|Meta\+Q|F[15]|F11|F12)$/.test(key),
    )
  )
    return "Your browser or operating system may reserve this combination. Use Record to check whether this page receives it.";
  return null;
}
