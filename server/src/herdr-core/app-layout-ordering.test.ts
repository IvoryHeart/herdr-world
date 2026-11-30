import { expect, test } from "bun:test";
import { AppDocument, appIntentIds, editAppDocument } from "./app-layout-edit";
import { coreWorld } from "./testing/core-world";

// Exhaust all placements of two ordered app commits at the five awaited
// boundaries of one adoption. Both writes operate on the real framed core
// adapter; conflicts force a fresh read/transform rather than a stale replay.
const cuts = ["read", "inspect", "keep", "set", "readback"] as const;
for (let first = 0; first < cuts.length; first++)
  for (let second = first; second < cuts.length; second++) {
    test(`two editors: ${cuts[first]} then ${cuts[second]}`, async () => {
      const w = await coreWorld();
      try {
        const address = w.fake.create({ argv: ["/bin/sh"], keep: false });
        w.fake.setDocument("herdr-app", {
          future: { original: true },
          spaces: [{ id: "target", name: "Review", tabs: [] }],
        });
        await w.connect();
        const lease = w.lease();
        const runtime = lease.runtime;
        let editor = 0;
        const observedVersions: number[] = [];
        const sentVersions: number[] = [];
        const seen = new Set<string>();
        const boundary = (cut: (typeof cuts)[number]) => {
          if (seen.has(cut)) return;
          seen.add(cut);
          for (const index of [first, second]) {
            if (cuts[index] !== cut) continue;
            const read = w.fake.document("herdr-app");
            const doc = new AppDocument(read.value, read.version);
            doc.raw[`editor${++editor}`] = { retained: true };
            doc.ensureSpace(`foreign-${editor}`, `External ${editor}`);
            w.fake.setDocument("herdr-app", doc.raw);
          }
        };
        const read = runtime.documentRead.bind(runtime);
        runtime.documentRead = async (f) => {
          const value = await read(f);
          observedVersions.push(value.version);
          boundary("read");
          return value;
        };
        const inspect = runtime.inspect.bind(runtime);
        runtime.inspect = async (f) => {
          const value = await inspect(f);
          boundary("inspect");
          return value;
        };
        const keep = runtime.keep.bind(runtime);
        runtime.keep = async (f) => {
          await keep(f);
          boundary("keep");
        };
        const set = runtime.documentWrite.bind(runtime);
        runtime.documentWrite = async (f, value, version) => {
          sentVersions.push(version);
          const result = await set(f, value, version);
          boundary("set");
          return result;
        };
        const refresh = runtime.appLayout.refresh;
        runtime.appLayout.refresh = async () => {
          await refresh();
          boundary("readback");
          await refresh();
        };
        const ids = appIntentIds();
        const layout = await editAppDocument(
          lease,
          () => (doc) =>
            doc.adopt("target", "new-tab", address, ids, "Builder"),
          [address],
        );
        const committed = new AppDocument(layout.raw, layout.version);
        expect(editor).toBe(2);
        expect(committed.raw).toMatchObject({
          future: { original: true },
          editor1: { retained: true },
          editor2: { retained: true },
        });
        expect(committed.layout.spaces.map((s) => s.id)).toEqual([
          "target",
          "foreign-1",
          "foreign-2",
        ]);
        expect(committed.place(address)).toEqual({
          space: "target",
          tab: "new-tab",
        });
        expect(committed.layout.spaces[0]!.tabs).toHaveLength(1);
        expect(w.fake.terminal(address)).toMatchObject({
          keep: true,
          state: "live",
        });
        expect(sentVersions).toEqual(
          observedVersions.slice(0, sentVersions.length),
        );
        expect(sentVersions.length).toBeLessThanOrEqual(2);
      } finally {
        await w.dispose();
      }
    });
  }
