import type { ConnectionClient } from "../../api";

/**
 * A connection client whose Files reads and file addresses all name the
 * document's folder (`document_folder`); the host refuses anything else.
 */
export function documentFolderClient(
  base: ConnectionClient,
  folder: string,
): ConnectionClient {
  return {
    get connectionId() {
      return base.connectionId;
    },
    get generation() {
      return base.generation;
    },
    get serverRuntimeGeneration() {
      return base.serverRuntimeGeneration;
    },
    documentFolder: folder,
    isCurrent: () => base.isCurrent(),
    acceptsServerGeneration: (value) => base.acceptsServerGeneration(value),
    call: (method, params, timeout, options) =>
      method.startsWith("file.")
        ? base.call(
            method,
            { ...params, document_folder: folder },
            timeout,
            options,
          )
        : base.call(method, params, timeout, options),
  };
}
