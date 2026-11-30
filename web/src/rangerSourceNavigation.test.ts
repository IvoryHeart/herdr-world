import { expect, test } from "bun:test";
import { openRangerSource } from "./rangerSourceNavigation";
import { store } from "./store";

test("Ranger file navigation keeps source identity and rejects retired or refused admission", async () => {
  const original = {
    get: store.get,
    notify: store.notify,
    focus: store.focusWorkspaceSource,
  };
  const source = {
    id: "source",
    title: "Example",
    kind: "history" as const,
    connection_id: "alpha",
    runtime_generation: 7,
    workspace_id: "workspace",
    pane_id: "pane",
    read_at: "2026-01-01T00:00:00Z",
  };
  const file = { path: "/project/reference/main.ts", line: 12 };
  const notices: unknown[] = [];
  const selections: unknown[] = [];
  let generation = 7,
    opened = 0,
    focuses = 0;
  store.get = () => ({
    ...original.get(),
    connections: [
      {
        id: "alpha",
        label: "Example",
        source: "local",
        is_default: true,
        state: "ready",
        generation,
      },
    ],
  });
  store.notify = (notice) => {
    notices.push(notice);
  };
  store.focusWorkspaceSource = async () => {
    focuses++;
    return true;
  };
  try {
    await openRangerSource(source, file, {
      preferInspector: false,
      select: async (selection) => {
        selections.push(selection);
        return true;
      },
      onOpened: () => {
        opened++;
      },
    });
    expect(selections).toEqual([
      {
        connectionId: "alpha",
        runtimeGeneration: 7,
        workspaceId: "workspace",
        paneId: "pane",
        view: "files",
        file,
      },
    ]);
    expect(opened).toBe(1);
    expect(focuses).toBe(0);
    await openRangerSource(source, file, {
      preferInspector: false,
      select: async () => false,
      onOpened: () => {
        opened++;
      },
    });
    expect(opened).toBe(1);
    expect(notices.length).toBe(1);
    const pending = Promise.withResolvers<boolean>();
    const opening = openRangerSource(source, file, {
      preferInspector: false,
      select: () => pending.promise,
      onOpened: () => {
        opened++;
      },
    });
    generation = 8;
    pending.resolve(true);
    await opening;
    expect(opened).toBe(1);
    await openRangerSource(source, file, {
      preferInspector: false,
      select: async (selection) => {
        selections.push(selection);
        return true;
      },
      onOpened: () => {
        opened++;
      },
    });
    expect(selections.length).toBe(1);
    generation = 7;
    await openRangerSource(source, file, {
      preferInspector: false,
      onOpened: () => {
        opened++;
      },
    });
    expect(opened).toBe(1);
    expect(focuses).toBe(0);
  } finally {
    store.get = original.get;
    store.notify = original.notify;
    store.focusWorkspaceSource = original.focus;
  }
});
