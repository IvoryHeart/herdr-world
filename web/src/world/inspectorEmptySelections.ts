import type { ActiveDiffSelection } from "../components/DiffViewerPanel";
import type { ActiveFilePreviewSelection } from "../components/FilePreviewContent";

/** The agent window's Changes selection before anything is chosen. */
export const emptyDiff = (): ActiveDiffSelection => ({
  entry: null,
  file: null,
  loading: false,
  error: null,
  entries: [],
  files: {},
  fileErrors: {},
  summaryLoading: false,
});

/** The agent window's Files selection before anything is chosen. */
export const emptyFile = (): ActiveFilePreviewSelection => ({
  entry: null,
  preview: null,
  loading: false,
  error: null,
});
