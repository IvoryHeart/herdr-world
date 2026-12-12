import { useSyncExternalStore } from "react";
import { worldLocalStorage } from "../../browserStorage";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
} from "../officePreferences";
import type { RoomMarks } from "./roomMarks";

function subscribe(listener: () => void) {
  window.addEventListener(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT, listener);
  return () =>
    window.removeEventListener(
      WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
      listener,
    );
}

const read = () => readOfficePreferences(worldLocalStorage).roomMarks;

/** The Room labels setting in this browser, as it changes (roomMarks.ts). */
export function useRoomMarks(): RoomMarks {
  return useSyncExternalStore(subscribe, read, read);
}
