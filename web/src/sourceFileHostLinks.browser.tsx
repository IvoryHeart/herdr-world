import { clock as fixtureTime } from "./world/testing/installTestClock";
import { presentTestFrame } from "./world/testing/testClock";
import {
  mountSourceLinksFixture,
  type SourceLinksFixtureData,
} from "./testing/SourceLinksFixture";

// #1790, #1988: Chat links of an agent with no worktree open in the file
// viewer on the host's Files rules; media previews or explains; a link that
// cannot open says why in the viewer; Chat stays shown with its width and its
// place.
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
const { main, paths } = data;
const filler = Array.from({ length: 30 }, (_, i) => ({
  cwd: main,
  text: `Progress note ${i + 1}: checked the scratch folder and kept going with the next step.`,
}));
const { target, viewer, viewerStore, reads, changeView, setViewerHostStale } =
  mountSourceLinksFixture(
    {
      ...data,
      chat: [
        ...filler,
        {
          cwd: main,
          text: "[Report](report.ts:12) [Clip](clip.mp4) [Data](data.bin) [Missing](missing.ts:3)",
        },
        // An older transcript without its working folder.
        { text: "[Unrecorded](notes.ts:2)" },
      ],
    },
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

const chat = () => target.querySelector(".inspector-history-resource");
const list = () => target.querySelector<HTMLElement>(".agent-history-chat");
// Reading a file never takes the agent window away from Chat.
const chatShown = () =>
  !!target.querySelector(".inspector-history-resource:not(.is-hidden)");
const viewerShown = () => {
  const detail = viewer.querySelector<HTMLElement>(".file-viewer-detail");
  const box = detail?.getBoundingClientRect();
  return !!box && box.width > 0 && box.height > 0;
};
const clickLink = (label: string) => {
  const link = [...chat()!.querySelectorAll<HTMLAnchorElement>("a")].find(
    (anchor) => anchor.textContent === label,
  );
  check(link, `${label} link must render in Chat`);
  link?.click();
};
const backToChat = async () => {
  changeView("history");
  await presentTestFrame(fixtureTime);
  await advance();
};
const reason = () =>
  viewer.querySelector(".file-preview-state[role=alert]")?.textContent ?? "";
const downloadOf = (selector: string) =>
  viewer.querySelector<HTMLAnchorElement>(`${selector} a[download]`);
const fileUrl = (href: string | null | undefined) =>
  new URL(href ?? "/", location.href).searchParams;
const width = innerWidth;

async function chatKeepsWidth(when: string) {
  await backToChat();
  const resource = chat()!.getBoundingClientRect();
  const column = chat()!.querySelector(".agent-chat")?.getBoundingClientRect();
  const composer = chat()!
    .querySelector(".agent-chat-composer")
    ?.getBoundingClientRect();
  check(
    column && column.width >= resource.width - 20,
    `Chat must keep its full column ${when} at ${width}px (${column?.width}/${resource.width})`,
  );
  check(
    composer && composer.width >= Math.min(320, resource.width - 40),
    `The message box must keep a usable width ${when} at ${width}px (${composer?.width})`,
  );
  check(
    !chat()!.querySelector("[role=alert], .workspace-inspector-unavailable"),
    `Chat must show no link notice ${when}`,
  );
}

async function run() {
  await advance();
  await advance();
  await advance();
  check(
    width === Number(new URLSearchParams(location.search).get("width")),
    "The fixture must use the requested CSS viewport width",
  );
  check(
    !data.observation.selectedCandidateId,
    "The synthetic agent must have no worktree",
  );
  check(
    data.observation.state === "unavailable" &&
      data.observation.unavailableEvidence?.length === 1,
    "The synthetic agent's folder must be reported as removed (#2025)",
  );
  // Read back in Chat; the place must survive opening files.
  await opened(
    () => (list()?.scrollHeight ?? 0) > (list()?.clientHeight ?? 0) * 2,
    "Chat did not render a long conversation",
  );
  const scroller = list()!;
  scroller.scrollTop = Math.round(scroller.scrollHeight / 3);
  scroller.dispatchEvent(new Event("scroll"));
  await presentTestFrame(fixtureTime);
  await advance();
  const place = scroller.scrollTop;

  // A file in the agent's working folder opens in the viewer; Chat stays.
  clickLink("Report");
  await opened(
    () =>
      viewer.querySelector(".cm-activeLine")?.textContent ===
      "// report line 12",
    "Report did not open at line 12",
  );
  check(viewerShown(), "Report must open in the file viewer");
  check(chatShown(), `Chat must stay shown at ${width}px`);
  check(
    reads.some(
      (read) => read.path === paths.report && !("agent_worktree" in read),
    ),
    "Without a worktree the read must use the host's Files rules (no binding)",
  );
  check(
    !viewer.querySelector(".workspace-inspector-unavailable"),
    "The viewer must show the file, not ask to choose a worktree",
  );
  check(
    viewerStore.getState().panes[0]?.activePath === paths.report,
    "The viewer must hold the file by its host path",
  );
  // A stale host keeps the last text and says so, reads nothing meanwhile,
  // and reads again once it is current.
  const readsBeforeStale = reads.length;
  const notice = () =>
    viewer.querySelector(".file-viewer-notice")?.textContent ?? "";
  setViewerHostStale(true);
  await opened(
    () => notice() === "Host offline or stale · showing the last text",
    "A stale host must say so in the viewer",
  );
  check(
    viewer.querySelector(".cm-activeLine")?.textContent === "// report line 12",
    "A stale host must keep the last text",
  );
  check(
    reads.length === readsBeforeStale,
    "Nothing may be read while the host is stale",
  );
  setViewerHostStale(false);
  await opened(
    () => !notice() && reads.length > readsBeforeStale,
    "The viewer must read again once the host is current",
  );
  await backToChat();
  check(
    Math.abs(list()!.scrollTop - place) < 4,
    `Chat must keep its scroll position at ${width}px (${place} → ${list()!.scrollTop})`,
  );

  // A video previews, or explains and offers Download: never an empty viewer.
  clickLink("Clip");
  await opened(
    () =>
      !!viewer.querySelector(".file-preview-video video") ||
      !!viewer.querySelector(".file-preview-unpreviewable"),
    "Clip did not open",
  );
  check(chatShown(), "Clip must leave Chat shown");
  const video = viewer.querySelector<HTMLVideoElement>(
    ".file-preview-video video",
  );
  check(video, "A video file must get a video preview");
  const source = fileUrl(video?.getAttribute("src"));
  check(
    source.get("inline") === "1" &&
      source.get("path") === paths.clip &&
      !source.has("agent_worktree"),
    "The video must stream from the host file without a binding",
  );
  // The synthetic clip cannot decode: await the element's own error.
  if (video && !video.error)
    await new Promise((resolve) =>
      video.addEventListener("error", resolve, { once: true }),
    );
  await opened(
    () =>
      !!viewer
        .querySelector(".file-preview-unpreviewable")
        ?.textContent?.includes("can't play"),
    "An unplayable video must explain itself",
  );
  const clipDownload = fileUrl(
    downloadOf(".file-preview-unpreviewable")?.getAttribute("href"),
  );
  check(
    clipDownload.get("path") === paths.clip && !clipDownload.has("inline"),
    "An unplayable video must offer Download",
  );
  await backToChat();

  // A file no preview can show says so plainly and offers Download.
  clickLink("Data");
  await opened(
    () =>
      !!viewer
        .querySelector(".file-preview-unpreviewable")
        ?.textContent?.includes("can't be previewed"),
    "An unpreviewable file must explain itself",
  );
  check(
    fileUrl(
      downloadOf(".file-preview-unpreviewable")?.getAttribute("href"),
    ).get("path") === paths.data,
    "An unpreviewable file must offer Download",
  );
  await chatKeepsWidth("after an unpreviewable file");

  // A link that cannot open gives its reason in one line in the viewer.
  clickLink("Missing");
  await opened(() => reason().includes(paths.missing), "Missing did not open");
  check(chatShown(), "A missing file must leave Chat shown");
  await chatKeepsWidth("after a missing file");
  // A relative link with no recorded folder stays plain text, its reason on
  // hover, and never opens a guessed file (#1981).
  const unrecorded = [
    ...chat()!.querySelectorAll<HTMLElement>(".source-file-refused"),
  ].find((element) => element.textContent === "Unrecorded");
  check(unrecorded, "An unrecorded link must stay plain text");
  check(
    unrecorded?.getAttribute("title")?.includes("published no folder"),
    "An unrecorded link must give its reason on hover",
  );
  check(
    ![...chat()!.querySelectorAll("a")].some(
      (anchor) => anchor.textContent === "Unrecorded",
    ),
    "An unrecorded link must not be clickable",
  );
  check(
    !reads.some((read) => String(read.path).endsWith("notes.ts")),
    "An unrecorded link must read no file",
  );
  await chatKeepsWidth("after a link that cannot open");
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
