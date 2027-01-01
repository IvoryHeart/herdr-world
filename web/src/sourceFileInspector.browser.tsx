import { clock as fixtureTime } from "./world/testing/installTestClock";
import { selectShortcutPreset } from "./shortcutPreferences";
import { Terminal, type ILinkProvider, type ILink } from "@xterm/xterm";
import { registerTerminalLinkProvider } from "./terminalLinkProvider";
import {
  mountSourceLinksFixture,
  type SourceLinksFixtureData,
} from "./testing/SourceLinksFixture";
const failures: string[] = [];
let copiedPath = "";
Object.defineProperty(navigator, "clipboard", {
  value: {
    writeText: async (text: string) => {
      copiedPath = text;
    },
  },
  configurable: true,
});
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(message);
};
const advance = (ms = 100) => fixtureTime.advance(ms);
const data: SourceLinksFixtureData = await fetch("/fixture-data").then(
  (response) => response.json(),
);
// Opening a source link reads the file on the test server and shows it in
// the lazily loaded preview: real I/O, on real time. Load the preview's code
// now, and let a wait spend test time only while no host read is
// outstanding, so a slow read on a busy machine cannot use up its deadline.
await Promise.all([
  import("./components/FilePreviewContent"),
  import("codemirror"),
  import("@codemirror/state"),
  import("@codemirror/view"),
  import("@codemirror/search"),
]);
const hostCalls = new Set<Promise<unknown>>();
const opened = async (done: () => boolean, message: string) => {
  for (;;) {
    await fixtureTime.until(() => done() || hostCalls.size > 0, message);
    if (done()) return;
    await Promise.allSettled([...hostCalls]);
  }
};
const {
  target,
  host,
  viewer,
  reads,
  resolves,
  candidate,
  subject,
  observation,
  initial,
  changeView,
  terminalFile,
} = mountSourceLinksFixture(data, (method, params) => {
  const call = (async () => {
    const answer = await fetch("/rpc", {
      method: "POST",
      body: JSON.stringify({
        method,
        params,
        connectionId: "box",
        generation: data.generation,
      }),
    }).then((response) => response.json());
    if (answer.error) throw new Error(answer.error);
    return answer.result;
  })();
  hostCalls.add(call);
  void call.then(
    () => hostCalls.delete(call),
    () => hostCalls.delete(call),
  );
  return call;
});

async function run() {
  // Wait for React, lazy resource modules and CodeMirror in the browser fixture.
  await advance();
  await advance();
  await advance();
  const origin = location.href;
  check(
    innerWidth === Number(new URLSearchParams(location.search).get("width")),
    "The fixture must use the requested CSS viewport width",
  );
  const chat = () => target.querySelector(".inspector-history-resource");
  const link = [...chat()!.querySelectorAll<HTMLAnchorElement>("a")].find(
    (anchor) => anchor.textContent === "Open source",
  );
  check(link, "The real Chat transcript must render its local Markdown link");
  link?.click();
  await opened(
    () =>
      viewer.querySelector(".cm-activeLine")?.textContent ===
      "const line12 = 12;",
    "Source line 12 was not rendered",
  );
  check(
    target.querySelector(".inspector-history-resource:not(.is-hidden)") &&
      target.querySelector(".inspector-files-resource.is-hidden"),
    "Clicking Chat source must keep Chat shown and open the file in the viewer",
  );
  check(
    location.href === origin,
    "A source link must preserve the browser location",
  );
  check(
    resolves.some(
      (resolve) =>
        (resolve.paths as string[]).includes("src/main.ts") &&
        JSON.stringify(resolve.agent_worktree) ===
          JSON.stringify({
            subject,
            revision: observation.revision,
            candidateId: candidate.candidateId,
          }),
    ),
    "The link must resolve through its originating worktree and runtime",
  );
  check(
    reads.some(
      (read) =>
        read.path === `${data.main}/src/main.ts` && !("agent_worktree" in read),
    ),
    "The viewer must read the file by its own path, not the agent's folder",
  );
  const detail = viewer.querySelector<HTMLElement>(".file-viewer-detail");
  check(
    detail &&
      detail.getBoundingClientRect().width > 0 &&
      detail.getBoundingClientRect().height > 0,
    "The viewer must show the file, including on phones",
  );
  check(
    viewer.querySelector(".cm-activeLine")?.textContent ===
      "const line12 = 12;",
    "The source preview must reveal line 12",
  );
  changeView("history");
  await advance();
  const inline = [...chat()!.querySelectorAll<HTMLAnchorElement>("a")].find(
    (anchor) => anchor.textContent === `${data.main}/src/main.ts:7`,
  );
  check(inline, "Inline source references must also be clickable");
  inline?.click();
  await opened(
    () =>
      viewer.querySelector(".cm-activeLine")?.textContent ===
      "const line7 = 7;",
    "The new source line was not rendered",
  );
  check(
    viewer.querySelector(".cm-activeLine")?.textContent === "const line7 = 7;",
    "Reopening the same file must reveal the newly requested line",
  );
  check(
    document.querySelectorAll(".workspace-inspector").length === 1,
    "Source navigation must reuse the existing Inspector",
  );
  changeView("history");
  await advance();
  const older = [...chat()!.querySelectorAll<HTMLAnchorElement>("a")].find(
    (anchor) => anchor.textContent === "Older recorded file",
  );
  check(older, "The older message must render its relative source link");
  older?.click();
  await opened(
    () =>
      viewer.querySelector(".cm-activeLine")?.textContent ===
      "// sibling line 12",
    "The older message did not open from its recorded folder",
  );
  check(
    resolves.some(
      (resolve) =>
        (resolve.paths as string[]).includes(data.paths.sibling!) &&
        JSON.stringify(resolve.agent_worktree) ===
          JSON.stringify({
            subject,
            revision: observation.revision,
            candidateId: candidate.candidateId,
          }),
    ) &&
      reads.some(
        (read) =>
          read.path === data.paths.sibling && !("agent_worktree" in read),
      ),
    "An older message must open its exact recorded host path, resolved with the current binding",
  );
  check(
    viewer
      .querySelector(".file-preview-location")
      ?.textContent?.includes("reference"),
    "The older message's preview must label its actual repository",
  );
  check(
    !target.querySelector(".inspector-history-resource [role=alert]"),
    "A known older folder must not ask the owner to choose a worktree",
  );
  changeView("history");
  await advance();
  for (const [label, kind] of [
    ["Worktree", "linked"],
    ["Ignored", "ignored"],
    ["Sibling", "sibling"],
    ["Missing", "missing"],
  ] as const) {
    changeView("history");
    await advance();
    const link = [...chat()!.querySelectorAll<HTMLAnchorElement>("a")].find(
      (anchor) => anchor.textContent === label,
    );
    check(link, `${label} link must render`);
    link?.click();
    await opened(
      () =>
        kind === "missing"
          ? !!viewer.querySelector(".file-preview-state[role=alert]")
          : viewer.querySelector(".cm-activeLine")?.textContent ===
            `// ${kind} line 12`,
      `${label} did not open`,
    );
    if (kind === "missing") {
      check(
        viewer
          .querySelector(".file-preview-state[role=alert]")
          ?.textContent?.includes("File not found"),
        "Missing must say File not found",
      );
      check(
        viewer
          .querySelector(".file-preview-state[role=alert]")
          ?.textContent?.includes(data.paths.missing),
        "Missing must show full path",
      );
      const copy = viewer.querySelector<HTMLButtonElement>(
        '[aria-label="Copy file path"]',
      );
      check(copy, "Missing must offer Copy");
      copy?.click();
      await opened(
        () => copiedPath === data.paths.missing,
        "Copy must write the missing path",
      );
    } else {
      check(
        viewer
          .querySelector(".file-preview-location")
          ?.textContent?.includes(
            kind === "linked"
              ? "topic"
              : kind === "sibling"
                ? "reference"
                : "demo",
          ),
        `${label} must label its actual repo/worktree`,
      );
    }
    check(location.href === origin, `${label} must not navigate the browser`);
  }
  for (const [label, kind] of [
    ["Worktree", "linked"],
    ["Ignored", "ignored"],
    ["Sibling", "sibling"],
    ["Missing", "missing"],
  ] as const) {
    const anchor = [
      ...host.querySelectorAll<HTMLAnchorElement>(
        "[data-testid=ranger-links] a",
      ),
    ].find((value) => value.textContent === label);
    anchor?.click();
    await opened(
      () =>
        kind === "missing"
          ? !!viewer.querySelector(".file-preview-state[role=alert]")
          : viewer.querySelector(".cm-activeLine")?.textContent ===
            `// ${kind} line 12`,
      `Ranger ${label} did not open`,
    );
    check(
      reads[reads.length - 1]?.path === data.paths[kind],
      `Ranger ${label} must keep the referenced host path`,
    );
  }
  // Real xterm detection and both desktop and phone activation carry the line
  // into the same qualified handoff used by the production terminal menu.
  selectShortcutPreset("linux");
  const terminal = new Terminal({ cols: 180, rows: 10 });
  const terminalHost = document.createElement("div");
  document.body.append(terminalHost);
  terminal.open(terminalHost);
  let provider: ILinkProvider | undefined;
  const originalRegister = terminal.registerLinkProvider.bind(terminal);
  terminal.registerLinkProvider = (value) => {
    provider = value;
    return originalRegister(value);
  };
  const links = registerTerminalLinkProvider(terminal, (path, _event, line) =>
    terminalFile(path, line),
  );
  for (const [kind, path] of Object.entries(data.paths)) {
    terminal.reset();
    let written = false;
    terminal.write(`${path}:9:2`, () => {
      written = true;
    });
    await fixtureTime.until(() => written, "Terminal write did not complete");
    const resolved = await new Promise<ILink[] | undefined>((resolve) =>
      provider!.provideLinks(1, resolve),
    );
    check(resolved?.length, `Terminal ${kind} must be clickable`);
    if (innerWidth < 600) {
      const touch = await links.resolveTouch(0, 2, () => true);
      check(
        touch?.kind === "file",
        `Phone terminal ${kind} must expose a file action`,
      );
      if (touch?.kind === "file") terminalFile(touch.value, touch.line);
    } else
      resolved?.[0]?.activate(new MouseEvent("click", { ctrlKey: true }), path);
    await opened(
      () =>
        kind === "missing"
          ? !!viewer.querySelector(".file-preview-state[role=alert]")
          : viewer.querySelector(".cm-activeLine")?.textContent ===
            `// ${kind} line 9`,
      `Terminal ${kind} did not open at line 9`,
    );
    check(
      location.href === origin,
      `Terminal ${kind} must preserve browser location`,
    );
  }
  links.dispose();
  terminal.dispose();
  terminalHost.remove();
  check(
    initial.connectionId === "box",
    "Every surface must use the originating core host",
  );
  await fetch("/result", {
    method: "POST",
    body: JSON.stringify({ failures }),
  });
}
void run().catch((error: unknown) =>
  fetch("/result", {
    method: "POST",
    body: JSON.stringify({ failures: [String(error)] }),
  }),
);
