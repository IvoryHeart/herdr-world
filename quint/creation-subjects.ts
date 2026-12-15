// One bundle boundary preserves shared singleton/class identities in fault controls.
export { bridge, UncertainRequestError } from "../web/src/api";
export {
  creationFailureMessage,
  creationPendingReason,
  creationSources,
  retainCreationSource,
  subscribeCreationSources,
  subscribeCreations,
} from "../web/src/creationRequests";
export {
  __storeTesting,
  connectionSnapshot,
  emptyServerSessionState,
  store,
} from "../web/src/store";
export {
  admitCreatedTerminal,
  createdTerminalIdentity,
} from "../web/src/world/createdTerminalAdmission";
