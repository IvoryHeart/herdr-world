import { expect, test } from "bun:test";
import {
  type CopyInOutcome,
  parseContainersList,
  parseCopyIn,
  parseStarted,
} from "./containersReply";
import { listing, running, wireListing } from "./sharing.fixture";

test("a list reply is read into typed containers, problems, hardening and harnesses", () => {
  const reply = JSON.parse(JSON.stringify(wireListing([running])));
  expect(parseContainersList(reply)).toEqual(listing([running]));
});

test("a container with no access mode reads as null; a harness reason is kept", () => {
  const reply = parseContainersList({
    ...wireListing(),
    containers: [{ ...running, access: null }],
  });
  expect(reply.containers[0]?.access).toBeNull();
  expect(reply.harnesses[1]?.support.reason).toBe("No adapter yet.");
});

test("a reply that is not the expected shape is refused in a plain sentence", () => {
  const refused = /not understood/;
  expect(() => parseContainersList(null)).toThrow(refused);
  expect(() => parseContainersList([])).toThrow(refused);
  expect(() =>
    parseContainersList({ ...wireListing(), containers: {} }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({
      ...wireListing(),
      containers: [{ ...running, state: "paused" }],
    }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({
      ...wireListing(),
      containers: [{ ...running, engine: "lxc" }],
    }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({
      ...wireListing(),
      harnesses: [{ id: "claude", support: { state: "maybe" } }],
    }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({ ...wireListing(), building: "lxc" }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({
      ...wireListing(),
      images: [{ engine: "docker", built: "yes" }],
    }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({ ...wireListing(), hardening: [1] }),
  ).toThrow(refused);
});

test("a start reply is the container; anything else is refused", () => {
  expect(parseStarted({ container: running })).toEqual(running);
  expect(() => parseStarted({})).toThrow(/not understood/);
  expect(() => parseStarted("ok")).toThrow(/not understood/);
});

const repo = {
  kind: "repository",
  path: "/home/example/app",
  branch: "main",
} as const;
const file = { kind: "file", path: "/home/example/notes.txt" } as const;

test("a copy-in reply is read into one outcome per item with the service's reasons", () => {
  const results: CopyInOutcome[] = [
    { item: repo, status: "copied", destination: "/workspace/app" },
    { item: file, status: "refused", reason: "It holds a private key." },
  ];
  const reply = { container: running.name, results, history_recorded: false };
  expect(parseCopyIn(reply, 2)).toEqual({
    container: running.name,
    results,
    historyRecorded: false,
  });
});

test("a copy-in reply that is malformed or counts wrongly is refused", () => {
  const refused = /not understood/;
  const good = {
    container: running.name,
    results: [{ item: file, status: "copied" }],
    history_recorded: true,
  };
  expect(parseCopyIn(good, 1).results).toHaveLength(1);
  expect(() => parseCopyIn(good, 2)).toThrow(refused);
  expect(() => parseCopyIn({ ...good, container: running }, 1)).toThrow(
    refused,
  );
  expect(() => parseCopyIn({ ...good, history_recorded: "yes" }, 1)).toThrow(
    refused,
  );
  expect(() =>
    parseCopyIn({ ...good, results: [{ item: file, status: "done" }] }, 1),
  ).toThrow(refused);
  expect(() =>
    parseCopyIn(
      { ...good, results: [{ item: { kind: "folder" }, status: "copied" }] },
      1,
    ),
  ).toThrow(refused);
  expect(() =>
    parseCopyIn({ ...good, results: [{ item: repo, status: "copied" }, 1] }, 2),
  ).toThrow(refused);
  expect(() =>
    parseCopyIn(
      {
        ...good,
        results: [
          { item: { kind: "repository", path: "/a" }, status: "copied" },
        ],
      },
      1,
    ),
  ).toThrow(refused);
  expect(() => parseCopyIn(null, 1)).toThrow(refused);
});
