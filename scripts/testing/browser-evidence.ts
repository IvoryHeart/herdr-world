import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join, relative } from "node:path";

/**
 * Failure evidence for browser cases (CI only).
 *
 * When `HERDR_BROWSER_EVIDENCE_DIR` is set, the shared test browser records
 * every case's console and, as the case closes its browser context, a
 * screenshot and the page's state (see `PAGE_EVIDENCE_EXPRESSION`). That goes
 * to a staging folder. A case that fails its first attempt asks the session,
 * before its retry, to keep its file's staged entries. A run that fails
 * without naming a failed case (its file watchdog killed it, or it crashed
 * before Bun wrote JUnit) keeps every context its cases abandoned instead.
 * Everything else is deleted when the session closes. Without the variable nothing is recorded,
 * no page script is added and no screenshot is taken.
 */
export const EVIDENCE_ENV = "HERDR_BROWSER_EVIDENCE_DIR";

/** Bounds: one entry stays small; one runner's artifact stays bounded. */
export const EVIDENCE_LIMITS = {
  consoleEntries: 200,
  consoleText: 2000,
  pageBytes: 256 * 1024,
  entriesPerFile: 8,
  totalBytes: 40 * 1024 * 1024,
};

export function evidenceDirectory(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  return env[EVIDENCE_ENV] || undefined;
}

/** The test file that opened a browser context, relative to the checkout. */
export function evidenceFile(main = Bun.main, root = process.cwd()) {
  const path = relative(root, main).replace(/\\/g, "/");
  return /\.test\.[cm]?[jt]sx?$/.test(path) && !path.startsWith("..")
    ? path
    : undefined;
}

/**
 * Remembers where the last pointer event landed, so the evidence can name the
 * element under the pointer (passive and capture-phase: it changes no event),
 * and the last report a fixture posted to its `/result` endpoint.
 */
export const PAGE_TRACKER_SCRIPT = `(() => {
  const fetch = globalThis.fetch;
  globalThis.fetch = function (input, options) {
    if (String(input?.url ?? input).includes("/result"))
      globalThis.__herdrEvidenceResult = typeof options?.body === "string" ? options.body.slice(0, 16384) : String(options?.body ?? "");
    return fetch.call(this, input, options);
  };
  const record = (event) => {
    globalThis.__herdrEvidencePointer = {
      type: event.type,
      pointerType: event.pointerType,
      x: event.clientX,
      y: event.clientY,
    };
  };
  for (const type of ["pointermove", "pointerover", "pointerdown", "pointerup"])
    addEventListener(type, record, { capture: true, passive: true });
})()`;

/**
 * Evaluated in the page as its context closes. Overlays, the focused element,
 * the element under the last pointer, progress markers and the body, bounded.
 */
export const PAGE_EVIDENCE_EXPRESSION = `(() => {
  const limit = ${EVIDENCE_LIMITS.pageBytes};
  const html = (element, max = 4000) => element ? String(element.outerHTML).slice(0, max) : null;
  const describe = (element) => {
    if (!element) return null;
    const rect = element.getBoundingClientRect?.();
    return {
      tag: element.tagName?.toLowerCase(),
      id: element.id || undefined,
      className: typeof element.className === "string" ? element.className.slice(0, 200) : undefined,
      label: element.getAttribute?.("aria-label") ?? undefined,
      title: element.getAttribute?.("title") ?? undefined,
      rect: rect && { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      html: html(element, 1500),
    };
  };
  const pointer = globalThis.__herdrEvidencePointer ?? null;
  const under = pointer ? document.elementFromPoint(pointer.x, pointer.y) : null;
  const overlays = Array.from(
    document.querySelectorAll("[role=tooltip],[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[aria-modal=true],[popover]"),
  ).slice(0, 20).map(describe);
  const progress = {};
  for (const key of Object.keys(globalThis)) {
    if (!/^__\\w*(progress|stage|phase|step|status|marker)/i.test(key)) continue;
    const value = globalThis[key];
    if (typeof value === "function") continue;
    try { progress[key] = JSON.parse(JSON.stringify(value ?? null)); } catch { progress[key] = String(value); }
  }
  const body = document.body ? document.body.outerHTML : "";
  return JSON.stringify({
    url: location.href,
    readyState: document.readyState,
    title: document.title,
    viewport: { width: innerWidth, height: innerHeight, devicePixelRatio, scrollX, scrollY },
    visibility: document.visibilityState,
    focused: document.hasFocus(),
    activeElement: describe(document.activeElement),
    result: globalThis.__herdrEvidenceResult ?? null,
    pointer,
    underPointer: describe(under),
    underPointerPath: (() => {
      const path = [];
      for (let element = under; element && path.length < 12; element = element.parentElement)
        path.push([element.tagName.toLowerCase(), element.id && "#" + element.id, typeof element.className === "string" && element.className && "." + element.className.trim().split(/\\s+/).join(".")].filter(Boolean).join(""));
      return path;
    })(),
    overlays,
    progress: JSON.stringify(progress).length > 32768 ? JSON.stringify(progress).slice(0, 32768) : progress,
    bodyBytes: body.length,
    body: body.slice(0, limit),
  });
})()`;

type ConsoleEntry = { at: number; kind: string; text: string };

/** One bounded console ring per browser context. */
export function consoleRing() {
  const entries: ConsoleEntry[] = [];
  let dropped = 0;
  const push = (kind: string, text: string) => {
    entries.push({
      at: Math.round(performance.now()),
      kind,
      text: text.slice(0, EVIDENCE_LIMITS.consoleText),
    });
    if (entries.length > EVIDENCE_LIMITS.consoleEntries) {
      entries.shift();
      dropped++;
    }
  };
  const value = (argument: {
    type?: string;
    value?: unknown;
    description?: string;
    unserializableValue?: string;
  }) =>
    argument.type === "string"
      ? String(argument.value)
      : (argument.description ??
        argument.unserializableValue ??
        JSON.stringify(argument.value));
  return {
    consoleCalled(event: {
      type: string;
      args?: Parameters<typeof value>[0][];
    }) {
      push(`console.${event.type}`, (event.args ?? []).map(value).join(" "));
    },
    exceptionThrown(event: {
      exceptionDetails?: {
        text?: string;
        exception?: { description?: string };
      };
    }) {
      const details = event.exceptionDetails;
      push(
        "exception",
        details?.exception?.description ?? details?.text ?? "exception",
      );
    },
    logEntry(event: {
      entry?: { level?: string; source?: string; text?: string; url?: string };
    }) {
      const entry = event.entry ?? {};
      push(
        `log.${entry.level ?? "info"}`,
        `${entry.source ?? ""}: ${entry.text ?? ""}${entry.url ? ` (${entry.url})` : ""}`,
      );
    },
    snapshot: () => ({ dropped, entries: [...entries] }),
  };
}

export type StagedEvidence = {
  file?: string;
  url: string;
  page?: string;
  console: ReturnType<ReturnType<typeof consoleRing>["snapshot"]>;
  screenshot?: string;
  verdict: number;
  error?: string;
};

const safe = (value: string) =>
  value.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "unknown";

const folderBytes = (path: string): number => {
  let total = 0;
  for (const name of readdirSync(path)) {
    const item = statSync(join(path, name));
    total += item.isDirectory() ? folderBytes(join(path, name)) : item.size;
  }
  return total;
};

/**
 * How strongly a closed context points at the failure: its case abandoned it
 * (a timeout or crash), its fixture reported failures, or its page logged an
 * error. A file's busiest table keeps its failing context ahead of passing ones.
 */
export function evidenceScore(evidence: StagedEvidence) {
  if (evidence.verdict !== 0) return 3;
  let result: unknown = null;
  try {
    result = evidence.page ? JSON.parse(evidence.page).result : null;
  } catch {}
  if (
    typeof result === "string" &&
    !/^\s*(\[\s*\]|\{\s*\}|null)?\s*$/.test(result)
  )
    return 2;
  return evidence.console.entries.some(
    (entry) =>
      entry.kind === "exception" ||
      entry.kind === "console.error" ||
      entry.kind === "log.error",
  )
    ? 1
    : 0;
}

/**
 * Staged entries live under `staging` until a failed case keeps its file's
 * entries (moved under `output/<file>/`); `discard()` removes the rest.
 */
export function evidenceStore(output: string, staging: string) {
  mkdirSync(staging, { recursive: true });
  type Entry = { path: string; file?: string; sequence: number; score: number };
  const fileOf = (entry: { file?: string }) => entry.file ?? "unknown-file";
  const staged: Entry[] = [];
  let sequence = 0;
  let full = false;
  let discarded = false;
  const keptBytes = () =>
    readdirSync(output)
      .filter((name) => !name.startsWith(".staging-"))
      .reduce((total, name) => {
        const path = join(output, name);
        return (
          total +
          (statSync(path).isDirectory()
            ? folderBytes(path)
            : statSync(path).size)
        );
      }, 0);
  const move = (entry: Entry, file: string) => {
    staged.splice(staged.indexOf(entry), 1);
    // Bounds count what is already kept, so every session of one CI job (a
    // World shard opens one per case) shares them.
    const target = join(output, safe(file));
    const count = existsSync(target)
      ? readdirSync(target, { withFileTypes: true }).filter((item) =>
          item.isDirectory(),
        ).length
      : 0;
    const bytes = full ? 0 : folderBytes(entry.path);
    if (
      full ||
      count >= EVIDENCE_LIMITS.entriesPerFile ||
      keptBytes() + bytes > EVIDENCE_LIMITS.totalBytes
    ) {
      if (!full && count < EVIDENCE_LIMITS.entriesPerFile) {
        full = true;
        writeFileSync(
          join(output, "LIMIT.txt"),
          `Evidence stopped at ${EVIDENCE_LIMITS.totalBytes} bytes.\n`,
        );
      }
      rmSync(entry.path, { recursive: true, force: true });
      return false;
    }
    mkdirSync(target, { recursive: true });
    renameSync(entry.path, join(target, basename(entry.path)));
    return true;
  };
  return {
    /** Stages a closed context; `keep` moves it straight to the output. */
    stage(context: string, evidence: StagedEvidence, keep = false) {
      // A context that closes after its session has nothing left to keep.
      if (discarded) return false;
      const path = join(
        staging,
        `${String(++sequence).padStart(5, "0")}-${safe(context)}`,
      );
      mkdirSync(path, { recursive: true });
      if (evidence.screenshot)
        writeFileSync(
          join(path, "screenshot.jpg"),
          Buffer.from(evidence.screenshot, "base64"),
        );
      let page: unknown;
      try {
        page = evidence.page ? JSON.parse(evidence.page) : null;
      } catch {
        page = evidence.page;
      }
      writeFileSync(
        join(path, "evidence.json"),
        JSON.stringify(
          {
            file: evidence.file,
            url: evidence.url,
            verdict: evidence.verdict,
            error: evidence.error,
            console: evidence.console,
            page,
          },
          null,
          1,
        ),
      );
      const entry = {
        path,
        file: evidence.file,
        sequence,
        score: evidenceScore(evidence),
      };
      staged.push(entry);
      return keep ? move(entry, fileOf(entry)) : false;
    },
    /**
     * Keeps the entries staged so far for `file`, those that point at a
     * failure first, then the latest; returns how many it kept. `cases` names
     * the failed cases for the reader.
     */
    keep(file: string, cases: string[] = []) {
      const matching = staged
        .filter((entry) => entry.file === file)
        .sort((a, b) => b.score - a.score || b.sequence - a.sequence);
      let kept = 0;
      for (const entry of matching) {
        if (kept >= EVIDENCE_LIMITS.entriesPerFile) {
          staged.splice(staged.indexOf(entry), 1);
          rmSync(entry.path, { recursive: true, force: true });
        } else if (move(entry, file)) kept++;
      }
      if (cases.length) {
        const target = join(output, safe(file));
        mkdirSync(target, { recursive: true });
        appendFileSync(
          join(target, "failed-cases.txt"),
          cases.map((name) => name.slice(0, 500)).join("\n") + "\n",
        );
      }
      return kept;
    },
    /**
     * Keeps every staged entry whose case abandoned its context (verdict not
     * 0), whatever file opened it, newest first; `note` says which run died.
     */
    keepAbandoned(note: string) {
      let kept = 0;
      for (const entry of staged
        .filter((item) => item.score === 3)
        .sort((a, b) => b.sequence - a.sequence))
        if (move(entry, fileOf(entry))) kept++;
      appendFileSync(
        join(output, "abandoned-runs.txt"),
        note.slice(0, 500) + "\n",
      );
      return kept;
    },
    discard() {
      discarded = true;
      rmSync(staging, { recursive: true, force: true });
      staged.length = 0;
    },
  };
}

const askSession = async (
  request:
    | { keepEvidence: string; cases: string[] }
    | { keepAbandoned: string },
  sessionEnv: Record<string, string | undefined>,
): Promise<number> => {
  const address = sessionEnv.HERDR_TEST_BROWSER;
  if (!address || !evidenceDirectory(sessionEnv)) return 0;
  try {
    const response = await fetch(address, {
      method: "POST",
      headers: {
        authorization: sessionEnv.HERDR_TEST_BROWSER_TOKEN!,
        "content-type": "application/json",
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return 0;
    return ((await response.json()) as { kept: number }).kept;
  } catch {
    // Evidence never changes a run's outcome.
    return 0;
  }
};

/**
 * Keep the failure evidence a file's cases left in the shared browser (CI
 * only; a no-op without a session or `HERDR_BROWSER_EVIDENCE_DIR`).
 */
export async function keepBrowserEvidence(
  file: string,
  cases: string[] = [],
  sessionEnv: Record<string, string | undefined> = process.env,
): Promise<number> {
  const kept = await askSession({ keepEvidence: file, cases }, sessionEnv);
  if (kept)
    console.info(
      `[browser-evidence] kept ${kept} browser context(s) of ${file}`,
    );
  return kept;
}

/**
 * Keep every context a failed run's cases abandoned, for a run that named no
 * failed case (CI only; a no-op without a session or evidence folder).
 */
export async function keepAbandonedBrowserEvidence(
  note: string,
  sessionEnv: Record<string, string | undefined> = process.env,
): Promise<number> {
  if (!sessionEnv.HERDR_TEST_BROWSER || !evidenceDirectory(sessionEnv))
    return 0;
  const kept = await askSession({ keepAbandoned: note }, sessionEnv);
  console.info(
    `[browser-evidence] ${note}; kept ${kept} abandoned browser context(s)`,
  );
  return kept;
}
