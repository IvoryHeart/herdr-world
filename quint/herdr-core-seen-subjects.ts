// The production modules the shared-seen replay drives. Implementation
// mutants substitute one of them inside an ignored bundle of this entry.

export { seenToShare } from "../server/src/herdr-core/shared-state";
export { CoreSeenSharer } from "../web/src/world/coreShared";
