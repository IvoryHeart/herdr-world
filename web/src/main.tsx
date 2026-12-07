import { coreFixtureEnabled } from "./coreFixture";
import { moveBoardRefuses } from "./world/moveBoardRefuses";
import { latePingMs } from "./latePing";
import { coreInstallFake } from "./coreInstall";
import { integrationsFixtureEnabled } from "./integrationsFixture";
import { initializeLayoutPreferences } from "./layoutPreferences";
import { initializeShortcutPreferences } from "./shortcutPreferences";
import { initializeInstanceName } from "./instanceName";
import { consumeFocusTest } from "./world/focusTest";
import { loadPreviewScene } from "./world/scale/previewSceneSlot";
import { syntheticScene } from "./world/scale/scaleScene";
import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/vendor.css";
import { OverlayScrollbarLayer } from "./components/OverlayScrollbarLayer";
import TitleSpinnerFixture from "./testing/TitleSpinnerFixture";
import ClaudeTapLockFixture from "./testing/ClaudeTapLockFixture";
import { consumeInspectorFocusTrial } from "./world/inspectorFocusTrial";

// Testing-only preview: consume the switch before view routing rewrites the URL.
const previewUrl = new URL(location.href);
consumeInspectorFocusTrial(previewUrl);
const sourceLinksFixture = previewUrl.searchParams.has("sourceLinksFixture");
if (sourceLinksFixture) {
  previewUrl.searchParams.delete("sourceLinksFixture");
  history.replaceState(history.state, "", previewUrl);
}
const SourceLinksFixture = React.lazy(
  () => import("./testing/SourceLinksFixture"),
);
const paneChatFixture = previewUrl.searchParams.has("paneChatFixture");
const messageFoldersFixture = previewUrl.searchParams.has(
  "messageFoldersFixture",
);
if (messageFoldersFixture) {
  previewUrl.searchParams.delete("messageFoldersFixture");
  history.replaceState(history.state, "", previewUrl);
}
const MessageFoldersFixture = React.lazy(
  () => import("./testing/MessageFoldersFixture"),
);
if (paneChatFixture) {
  previewUrl.searchParams.delete("paneChatFixture");
  history.replaceState(history.state, "", previewUrl);
}
const PaneChatFixture = React.lazy(() => import("./testing/PaneChatFixture"));
const questionBacklogFixture = previewUrl.searchParams.has(
  "questionBacklogFixture",
);
const titleSpinnerFixture = previewUrl.searchParams.has("titleSpinnerFixture");
const claudeTapLockFixture = previewUrl.searchParams.has(
  "claudeTapLockFixture",
);
const boardTextConflictFixture = previewUrl.searchParams.has(
  "boardTextConflictFixture",
);
// Testing-only: `?focusTest=1` offers 1-minute focus sessions in this tab.
const focusTest = consumeFocusTest(previewUrl);
const siblingQuestionsFixture = previewUrl.searchParams.has(
  "siblingQuestionsFixture",
);
if (
  siblingQuestionsFixture ||
  titleSpinnerFixture ||
  claudeTapLockFixture ||
  boardTextConflictFixture ||
  questionBacklogFixture ||
  focusTest
) {
  previewUrl.searchParams.delete("questionBacklogFixture");
  previewUrl.searchParams.delete("siblingQuestionsFixture");
  previewUrl.searchParams.delete("claudeTapLockFixture");
  previewUrl.searchParams.delete("titleSpinnerFixture");
  previewUrl.searchParams.delete("boardTextConflictFixture");
  history.replaceState(history.state, "", previewUrl);
}
const WorldFoundationApp = React.lazy(
  () => import("./world/WorldFoundationApp"),
);
const BoardTextConflictFixture = React.lazy(() =>
  import("./world/BoardView").then((module) => ({
    default: module.BoardTextConflictFixture,
  })),
);

const QuestionBacklogFixture = React.lazy(
  () => import("./testing/QuestionBacklogFixture"),
);
const SiblingQuestionsFixture = React.lazy(
  () => import("./testing/SiblingQuestionsFixture"),
);

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <pre
          style={{
            color: "#ff9a9a",
            padding: 20,
            whiteSpace: "pre-wrap",
            fontFamily: "monospace",
          }}
        >
          {this.state.error.message}
          {"\n\n"}
          {this.state.error.stack}
        </pre>
      );
    }
    return this.props.children;
  }
}

initializeLayoutPreferences();
initializeShortcutPreferences();
// Testing switches: read `?coreFixture`, `?coreInstall`,
// `?integrationsFixture`, `?moveBoardRefuses` and `?latePing` before any
// view rewrites the URL; each drops its parameter at once.
coreFixtureEnabled();
coreInstallFake();
moveBoardRefuses();
latePingMs();
integrationsFixtureEnabled();
const stopInstanceNameSync =
  siblingQuestionsFixture ||
  titleSpinnerFixture ||
  paneChatFixture ||
  messageFoldersFixture ||
  sourceLinksFixture ||
  claudeTapLockFixture ||
  boardTextConflictFixture ||
  questionBacklogFixture
    ? () => {}
    : initializeInstanceName();
if (import.meta.hot) import.meta.hot.dispose(stopInstanceNameSync);

const render = () =>
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <React.Suspense fallback={null}>
          {messageFoldersFixture ? (
            <MessageFoldersFixture />
          ) : sourceLinksFixture ? (
            <SourceLinksFixture />
          ) : paneChatFixture ? (
            <PaneChatFixture />
          ) : questionBacklogFixture ? (
            <QuestionBacklogFixture />
          ) : siblingQuestionsFixture ? (
            <SiblingQuestionsFixture />
          ) : titleSpinnerFixture ? (
            <TitleSpinnerFixture />
          ) : claudeTapLockFixture ? (
            <ClaudeTapLockFixture />
          ) : boardTextConflictFixture ? (
            <BoardTextConflictFixture />
          ) : (
            <WorldFoundationApp />
          )}
        </React.Suspense>
        <OverlayScrollbarLayer />
      </ErrorBoundary>
    </React.StrictMode>,
  );
// The World view's preview scene (`?scene=world-preview`) loads its data
// before the first render, outside Town's startup load (previewSceneSlot.ts).
const preview = loadPreviewScene(syntheticScene(location.search));
if (preview) void preview.then(render);
else render();
