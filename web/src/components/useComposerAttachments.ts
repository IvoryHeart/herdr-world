import { type RefObject, useLayoutEffect, useRef } from "react";
import {
  beginTerminalComposerUpload,
  finishTerminalComposerUpload,
  insertIntoTerminalComposerDraft,
  retainTerminalComposerUploadPaths,
  terminalComposerDraftKeyIsActive,
  terminalComposerSubmissionPending,
} from "../terminalComposer";
import { startAttachmentUploads } from "../attachmentUploads";
import { terminalUploadedPathsText } from "../terminalFileDrop";
import type { UploadProgress } from "../terminalImageUpload";

/** Uploads one file and resolves to the text to insert for it. */
export type ComposerUpload = (
  file: File,
  onProgress?: UploadProgress,
  retry?: boolean,
) => Promise<string>;

/** Explicit Retry can bind the same draft again after its composer remounts. */
const chatFileUploadBindings = new Map<
  string,
  {
    draftKey: string;
    attachmentScope: string;
    upload: ComposerUpload;
    uploadImage: ComposerUpload;
    prepareInsert: () => (path: string) => Promise<void>;
    isComposing: () => boolean;
    onError: (message: string) => void;
  }
>();

/** File selection, upload ownership and insertion for the shared composer. */
export function useComposerAttachments({
  draftKey,
  attachmentScope,
  surface,
  composingRef,
  onUploadImage,
  onUploadFile,
  onPreparePathInsertion,
  onError,
}: {
  draftKey: string;
  attachmentScope: string;
  surface: "chat" | "terminal";
  composingRef: RefObject<boolean>;
  onUploadImage: ComposerUpload;
  onUploadFile: ComposerUpload;
  onPreparePathInsertion?: () => (text: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const preparePathInsertion = () =>
    onPreparePathInsertion?.() ??
    (async (path: string) => {
      insertIntoTerminalComposerDraft(draftKey, path);
    });
  const prepareUpload = () => ({
    key: draftKey,
    upload: onUploadFile,
    insert: preparePathInsertion(),
  });
  const pickerCleanupRef = useRef<(() => void) | null>(null);
  const pickerUploadRef = useRef({ draftKey, upload: onUploadFile, owner: {} });
  useLayoutEffect(() => {
    const previous = pickerUploadRef.current;
    const binding = {
      draftKey,
      upload: onUploadFile,
      owner: previous.draftKey === draftKey ? previous.owner : {},
    };
    pickerUploadRef.current = binding;
    const retryBinding = {
      draftKey,
      attachmentScope,
      upload: onUploadFile,
      uploadImage: onUploadImage,
      prepareInsert: preparePathInsertion,
      isComposing: () => composingRef.current,
      onError,
    };
    if (surface === "chat") chatFileUploadBindings.set(draftKey, retryBinding);
    return () => {
      if (chatFileUploadBindings.get(draftKey) === retryBinding)
        chatFileUploadBindings.delete(draftKey);
    };
  }, [
    attachmentScope,
    draftKey,
    onUploadFile,
    onUploadImage,
    onPreparePathInsertion,
    onError,
    surface,
  ]);
  const mountedRef = useRef(true);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pickerUploadRef.current.owner = {};
    };
  }, []);

  const uploadAndInsert = async (
    files: File[],
    upload: ComposerUpload,
    insert = preparePathInsertion(),
    uploadDraftKey = draftKey,
    pasted = false,
  ) => {
    if (files.length === 0) return;
    if (
      composingRef.current ||
      terminalComposerSubmissionPending(uploadDraftKey)
    )
      return;
    // One chip per file; each path is inserted as its file finishes, so a
    // failed file can be retried without uploading the others again.
    await startAttachmentUploads(
      attachmentScope,
      files,
      async (file, onProgress, retry, retryDraftKey) => {
        // Explicit Retry may use the currently open, qualified conversation;
        // ordinary queue continuation keeps the original draft and binding.
        const binding =
          retry && surface === "chat"
            ? chatFileUploadBindings.get(retryDraftKey ?? uploadDraftKey)
            : undefined;
        if (
          retry &&
          surface === "chat" &&
          binding?.attachmentScope !== attachmentScope
        )
          throw new Error("Open this Chat and retry the upload.");
        const key = binding?.draftKey ?? uploadDraftKey;
        const deliver = binding?.prepareInsert() ?? insert;
        const isComposing =
          binding?.isComposing ?? (() => composingRef.current);
        const reportError = binding?.onError ?? onError;
        if (
          binding &&
          (isComposing() || terminalComposerSubmissionPending(key))
        )
          throw new Error(
            "Finish editing or sending before retrying the upload.",
          );
        const send = binding
          ? pasted && file.type.startsWith("image/")
            ? binding.uploadImage
            : binding.upload
          : upload;
        if (!beginTerminalComposerUpload(key))
          throw new Error("This pane's composer closed");
        let path: string | null = null;
        try {
          path = await (retry
            ? send(file, onProgress, true)
            : send(file, onProgress));
          if (surface === "chat" && !terminalComposerDraftKeyIsActive(key)) {
            retainTerminalComposerUploadPaths(
              key,
              terminalUploadedPathsText([path]),
            );
            path = null;
            throw new Error(
              "Upload target changed during upload. Reopen Chat and retry.",
            );
          }
          if (isComposing())
            throw new Error(
              "Path insertion deferred during text composition; path retained in Message draft",
            );
          await deliver(terminalUploadedPathsText([path]));
          path = null;
        } catch (error) {
          // Keep a successful upload's path when its insertion fails. Delivery
          // itself owns its fallback, so do not retry an uncertain PTY write.
          if (path !== null) {
            retainTerminalComposerUploadPaths(
              key,
              terminalUploadedPathsText([path]),
            );
            reportError(
              error instanceof Error ? error.message : "File upload failed",
            );
            return;
          }
          // Its failed row says why; repeat it while another draft shows or
          // once this composer is gone and no row is on screen.
          if (
            !binding &&
            (!mountedRef.current || pickerUploadRef.current.draftKey !== key)
          )
            reportError(
              error instanceof Error ? error.message : "File upload failed",
            );
          throw error;
        } finally {
          finishTerminalComposerUpload(key);
        }
      },
      uploadDraftKey,
    );
  };

  const pickFiles = (input: HTMLInputElement, context = prepareUpload()) => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length > 0)
      void uploadAndInsert(files, context.upload, context.insert, context.key);
  };

  const openFilePicker = () => {
    if (composingRef.current) return;
    const input = fileInputRef.current;
    if (!input) return;
    pickerCleanupRef.current?.();
    const context = prepareUpload();
    const owner = pickerUploadRef.current.owner;
    const cleanup = () => {
      input.removeEventListener("change", selected);
      input.removeEventListener("cancel", cleanup);
      pickerCleanupRef.current = null;
    };
    // Chat refreshes each file's uploader across transport reconnects
    // only while the exact draft owner stays mounted.
    const selected = (event: Event) => {
      event.stopPropagation();
      cleanup();
      if (surface !== "chat") {
        pickFiles(input, context);
        return;
      }
      const latest = pickerUploadRef.current;
      if (!input.isConnected || latest.owner !== owner) {
        input.value = "";
        onError("Upload target changed while choosing files");
        return;
      }
      pickFiles(input, {
        ...context,
        upload: (file, progress) => {
          const current = pickerUploadRef.current;
          if (current.owner !== owner) {
            return Promise.reject(
              new Error("Upload target changed during upload"),
            );
          }
          return current.upload(file, progress);
        },
      });
    };
    input.addEventListener("change", selected);
    input.addEventListener("cancel", cleanup);
    pickerCleanupRef.current = cleanup;
    input.click();
  };

  return {
    fileInputRef,
    openFilePicker,
    pickFiles,
    preparePathInsertion,
    uploadFiles: (files: File[]) => uploadAndInsert(files, onUploadFile),
    uploadPastedFiles: (files: File[]) =>
      uploadAndInsert(
        files,
        (file, onProgress) =>
          file.type.startsWith("image/")
            ? onUploadImage(file, onProgress)
            : onUploadFile(file, onProgress),
        preparePathInsertion(),
        draftKey,
        true,
      ),
  };
}
