/**
 * World's testing-only switches, read once at startup before any view
 * rewrites the address: `?coreFixture`, `?coreInstall`,
 * `?integrationsFixture`, `?moveBoardRefuses`, `?latePing` and
 * `?memoryFixture`. Each drops its parameter at once and keeps its value
 * for the page, so a switch whose reader runs only later (the Library,
 * opened from the World view's map) still sees it.
 */

import { coreFixtureEnabled } from "./coreFixture";
import { coreInstallFake } from "./coreInstall";
import { integrationsFixtureEnabled } from "./integrationsFixture";
import { latePingMs } from "./latePing";
import { memoryFixtureOn } from "./world/memory/memoryFixtureSwitch";
import { moveBoardRefuses } from "./world/moveBoardRefuses";

export function readTestingSwitches() {
  coreFixtureEnabled();
  coreInstallFake();
  moveBoardRefuses();
  latePingMs();
  integrationsFixtureEnabled();
  memoryFixtureOn();
}
