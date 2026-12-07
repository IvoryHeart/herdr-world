import { expect, test } from "bun:test";
import { parseContainersList, parseStarted } from "./containersReply";
import { listing, running } from "./sharing.fixture";

test("a list reply is read into typed containers, problems, hardening and harnesses", () => {
  const reply = listing([running]);
  expect(parseContainersList(JSON.parse(JSON.stringify(reply)))).toEqual(reply);
});

test("a container with no access mode reads as null; a harness reason is kept", () => {
  const reply = parseContainersList({
    ...listing(),
    containers: [{ ...running, access: null }],
  });
  expect(reply.containers[0]?.access).toBeNull();
  expect(reply.harnesses[1]?.support.reason).toBe("No adapter yet.");
});

test("a reply that is not the expected shape is refused in a plain sentence", () => {
  const refused = /not understood/;
  expect(() => parseContainersList(null)).toThrow(refused);
  expect(() => parseContainersList([])).toThrow(refused);
  expect(() => parseContainersList({ ...listing(), containers: {} })).toThrow(
    refused,
  );
  expect(() =>
    parseContainersList({
      ...listing(),
      containers: [{ ...running, state: "paused" }],
    }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({
      ...listing(),
      containers: [{ ...running, engine: "lxc" }],
    }),
  ).toThrow(refused);
  expect(() =>
    parseContainersList({
      ...listing(),
      harnesses: [{ id: "claude", support: { state: "maybe" } }],
    }),
  ).toThrow(refused);
  expect(() => parseContainersList({ ...listing(), hardening: [1] })).toThrow(
    refused,
  );
});

test("a start reply is the container; anything else is refused", () => {
  expect(parseStarted({ container: running })).toEqual(running);
  expect(() => parseStarted({})).toThrow(/not understood/);
  expect(() => parseStarted("ok")).toThrow(/not understood/);
});
