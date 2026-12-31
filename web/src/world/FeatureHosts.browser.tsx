import { clock as fixtureTime } from "./testing/installLightTownRenderer";
import { createRoot } from "react-dom/client";
import { STARTER_PROFILES } from "../../../shared/agentProfile";
import { DEFAULT_CHIMES } from "../../../shared/chimes";
import { bridge } from "../api";
import { FeatureHosts } from "../features/FeatureHosts";
import { Suspense } from "react";
import { openProfileEditor } from "./agentProfiles";
import { openApartments } from "./places/apartments/apartmentsStore";
import { setApartmentsClient } from "./places/apartments/useApartments";
import { fixtureHost, fixtureWorld } from "./board/boardFixture";
import { onLibraryRequest, takeLibraryRequest } from "./memory/libraryRequest";
import { openMemoryLibrary } from "./memory/memoryEvents";
import { setMemoryFixtureForTests } from "./memory/memoryFixture";
import { fixtureApartmentsClient } from "./testing/apartmentsFixture";
import { WORLD_VIEW_PATHS } from "./worldViewRouting";
import "../styles/tokens.css";
import "../styles/base.css";
import "./world.css";

// The feature slots as AgentDialogs mounts them, real CSS in real Chrome:
// Apartments and profiles retain their events and handoffs, and the Memory
// Library's request switches to Town, where it opens in place (its own
// suite, memory/MemoryLibrary.quick.browser.test.ts, covers that).
// Synthetic residents, starter profiles and the memory fixture.

const failures: string[] = [];
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(message);
};

Object.assign(bridge, {
  call: async (method: string) => {
    if (method === "world.profiles.get")
      return {
        version: 1,
        revision: 1,
        profiles: STARTER_PROFILES,
        assignments: [],
        // The service always sends whole chime settings (profile-store.ts).
        chimes: DEFAULT_CHIMES,
        town_master: null,
      };
    throw new Error(`Unavailable in the feature hosts fixture: ${method}`);
  },
  onControl: () => () => undefined,
  onStatus: () => () => undefined,
});
setApartmentsClient(fixtureApartmentsClient(Date.now()));
setMemoryFixtureForTests(true);

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);
async function until(test: () => unknown, what: string) {
  const deadline = performance.now() + 8_000;
  while (!test()) {
    if (performance.now() > deadline) throw new Error(`timed out: ${what}`);
    await fixtureTime.advance(25);
  }
}
const closeButton = (label: string) =>
  $(`button[aria-label="${label}"]`)?.click();

async function run() {
  const host = document.createElement("div");
  document.body.append(host);
  const world = fixtureWorld([
    fixtureHost("local", [{ label: "alpha", tabs: [] }]),
  ]);
  let launched: string | undefined;
  createRoot(host).render(
    <Suspense fallback={null}>
      <FeatureHosts slot="dialogs" world={world} onOpen={() => undefined} />
      <FeatureHosts
        slot="editors"
        world={world}
        onLaunch={(id) => {
          launched = id;
        }}
      />
    </Suspense>,
  );
  await fixtureTime.advance(100);
  let library: unknown = null;
  onLibraryRequest(() => {
    library = takeLibraryRequest();
  });
  check(!$(".apartments-dialog") && !library, "opened unasked");

  openApartments("ada");
  await until(() => $(".apartments-dialog"), "Apartments to open");
  await until(() => $("button.apartments-row"), "Apartments' residents");
  check(
    $<HTMLInputElement>('input[aria-label="Search residents"]')?.value ===
      "ada",
    "Apartments lost its search",
  );
  closeButton("Close apartments");
  await until(() => !$(".apartments-dialog"), "Apartments to close");

  const view = location.pathname;
  openMemoryLibrary({ connectionId: "memory-fixture", agentId: "w1:p1" });
  await until(() => library, "the Memory Library's request");
  check(
    JSON.stringify(library) ===
      JSON.stringify({ connectionId: "memory-fixture", agentId: "w1:p1" }),
    "the Library's request lost its host or reader",
  );
  check(
    location.pathname === WORLD_VIEW_PATHS.town,
    "the Library did not switch to Town",
  );
  check(!$(".memory-library"), "the Library opened as a dialog");
  history.replaceState(null, "", view);

  const profile = STARTER_PROFILES[1]!;
  openProfileEditor(profile.id);
  await until(() => $(".profile-form"), "agent profiles to open");
  const selected = $(".profile-roster-item[aria-pressed=true] b")?.textContent;
  check(selected?.startsWith(profile.name), "profile selection was lost");
  $(".profile-primary")?.click();
  check(launched === profile.id, "profile launch did not reach the shell");
  closeButton("Close agent profiles");
  await until(() => !$(".profile-editor"), "agent profiles to close");
  openProfileEditor();
  await until(() => $(".profile-editor"), "agent profiles to reopen");
  closeButton("Close agent profiles");
  await until(() => !$(".profile-editor"), "reopened profiles to close");
}

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", { method: "POST", body: JSON.stringify(failures) }),
  );
