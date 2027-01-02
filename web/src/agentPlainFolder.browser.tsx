import { clock as fixtureTime } from "./world/testing/installTestClock";
import { presentTestFrame } from "./world/testing/testClock";
import {
  mountSourceLinksFixture,
  type SourceLinksFixtureData,
} from "./testing/SourceLinksFixture";

// #2025: an agent in a plain folder (not in Git) gets that folder in Files;
// its window names the folder with one quiet not-in-Git line, and Changes is
// simply absent. Chat links open through the folder's binding.
const failures: string[] = [];
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(message);
};
const advance = (ms = 100) => fixtureTime.advance(ms);
const data: SourceLinksFixtureData = await fetch("/fixture-data").then(
  (response) => response.json(),
);
await Promise.all([
  import("./components/FilePreviewContent"),
  import("codemirror"),
  import("@codemirror/state"),
  import("@codemirror/view"),
]);
const hostCalls = new Set<Promise<unknown>>();
const settled = async (done: () => boolean, message: string) => {
  for (;;) {
    await fixtureTime.until(() => done() || hostCalls.size > 0, message);
    if (done()) return;
    await Promise.allSettled([...hostCalls]);
  }
};
const { main, paths } = data;
const { target, reads, changeView } = mountSourceLinksFixture(
  { ...data, chat: [{ cwd: main, text: "[Report](report.ts:12)" }] },
  (method, params) => {
    const call = (async () => {
      const answer = await fetch("/rpc", {
        method: "POST",
        body: JSON.stringify({ method, params }),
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
  },
  { window: true },
);
const width = innerWidth;
const visible = (element: Element | null) =>
  !!element && element.getBoundingClientRect().width > 0;
const tab = (label: string) =>
  [
    ...target.querySelectorAll<HTMLElement>(
      `[role=tab][aria-label="${label}"]`,
    ),
  ].some(visible);
const filesShown = () =>
  !!target.querySelector(".inspector-files-resource:not(.is-hidden)");
const line = () =>
  target.querySelector(".agent-worktree-line")?.textContent ?? "";
const folderName = main.split("/").pop()!;

async function run() {
  await advance();
  await advance();
  const selected = data.observation.candidates.find(
    (candidate) =>
      candidate.candidateId === data.observation.selectedCandidateId,
  );
  check(
    data.observation.state === "resolved" &&
      selected?.canonicalRoot === main &&
      selected.gitCommonDir === null,
    "The synthetic agent's plain folder must be its resolved folder",
  );

  changeView("files");
  await settled(
    () =>
      filesShown() &&
      !!target
        .querySelector(".inspector-files-resource")
        ?.textContent?.includes("report.ts"),
    `Files did not show the plain folder at ${width}px`,
  );
  check(
    !target.querySelector(".workspace-inspector-unavailable"),
    "Files must not ask to choose a worktree",
  );
  check(
    line().includes(folderName) && line().includes("not in Git"),
    `The window must name the folder and say it is not in Git (${line()})`,
  );
  check(
    !/unavailable|detached HEAD|choose/i.test(line()),
    `The window must show no worktree warning (${line()})`,
  );
  check(!tab("Changes"), `Changes must be absent at ${width}px`);
  check(!tab("Commits"), `Commits must be absent at ${width}px`);
  // A remembered Changes view shows Files instead of an empty Changes.
  changeView("changes");
  await presentTestFrame(fixtureTime);
  await advance();
  check(filesShown(), "A Changes request must keep showing Files");

  // A Chat link opens through the folder's binding, at its line.
  changeView("history");
  await presentTestFrame(fixtureTime);
  await advance();
  const link = [
    ...target.querySelectorAll<HTMLAnchorElement>(
      ".inspector-history-resource a",
    ),
  ].find((anchor) => anchor.textContent === "Report");
  check(link, "The Report link must render in Chat");
  link?.click();
  await settled(
    () =>
      target.querySelector(".cm-activeLine")?.textContent ===
      "// report line 12",
    "Report did not open at line 12",
  );
  check(
    reads.some(
      (read) =>
        (read.path === "report.ts" || read.path === paths.report) &&
        (read.agent_worktree as { candidateId?: string } | undefined)
          ?.candidateId === selected?.candidateId,
    ),
    "The Chat link must read through the plain folder's binding",
  );
  check(
    !target.querySelector(".agent-worktree-host-note"),
    "A file in the agent's folder is not a host read",
  );
}

try {
  await run();
} catch (error) {
  failures.push(String(error));
}
await fetch("/result", {
  method: "POST",
  body: JSON.stringify({ failures }),
});
