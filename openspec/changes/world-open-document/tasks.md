## Implementation

- [x] Shared check: which documents World may show on a host (room and agent folders; never a root or home folder), Unix and Windows.
- [x] `open doc <path>`: relative paths from the caller's folder, resolution on the caller's host or `--connection`, refusal, link and delivery as every kind.
- [x] The page checks the target again, opens the document window beside the view (full screen on a phone) and follows the file.
- [x] Rendering through the Files preview: Markdown with pictures, HTML, images, PDF and text, read relative to the allowed folder (HTML from an agent's folder renders too).
- [x] The host read checks the folder and refuses a real path (symlinks followed) outside it, and any write.
- [x] CLI help, skill text (version 17), capability notes.
- [x] An open document, and a file open in an agent window's Files, keep showing and refreshing by their own path after the agent's folder changes; the service remembers admitted folders (memory only, bounded) (a file opened from Files is held by the file viewer beside the window).
- [x] Tests: shared check, resolution and CLI, browser open path, following the file with a fake clock.

## Acceptance

- [ ] PR CI and independent review.
