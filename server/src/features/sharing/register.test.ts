import { expect, test } from "bun:test";
import { createLegacyRoutingLogger } from "../../connections/protocol";
import { createRpcDispatcher } from "../../service/rpc-dispatch";
import type { ShareCommand } from "../../share/grants/command";
import { SHARE_UID } from "../../share/peer/testing/shares";
import { admitVerb } from "../../verbs/admission";
import { ACTORS } from "../../verbs/types";
import { sharingVerbs } from "./verbs";

test("only the browser may ask for an invitation again, by a share's own id", () => {
  const [invite] = sharingVerbs;
  const admit = (actor: (typeof ACTORS)[number], uid: string) =>
    admitVerb(
      invite!,
      { uid },
      {
        actor,
        authorized: () => true,
        capabilities: () => new Set(["world"]),
        preconditions: () => true,
      },
    );
  admit("browser", SHARE_UID);
  expect(() => admit("browser", "demo")).toThrow();
  for (const actor of ACTORS.filter((each) => each !== "browser"))
    expect(() => admit(actor, SHARE_UID)).toThrow();
});

test("a share command reaches sharing through the browser's world.command, and a wrong one does not", async () => {
  const submitted: ShareCommand[] = [];
  const replies: string[] = [];
  const socket = {} as never;
  const dispatch = createRpcDispatcher(
    {
      clients: new Set([socket]),
      snapshotAdmission: { acknowledge: () => false },
      safeSend: (_socket: unknown, payload: string) => {
        replies.push(payload);
        return true;
      },
      markRpcError: () => {},
      logger: { warn: () => {} },
      sharing: {
        service: {
          commands: {
            submit: async (command: ShareCommand) => {
              submitted.push(command);
              return { id: command.id, state: "stored" };
            },
          },
        },
      },
    } as never,
    createLegacyRoutingLogger({ log: () => {} }),
  );
  const send = (value: object) =>
    dispatch(
      socket,
      JSON.stringify({
        id: "1",
        method: "world.command",
        params: {
          id: "c-1",
          entity: { kind: "share", uid: SHARE_UID },
          field: "revoke",
          expected: "2",
          value,
        },
      }),
    );
  await send({ container: "archive" });
  expect(submitted).toMatchObject([{ field: "revoke", confirmed: false }]);
  expect(replies.at(-1)).toContain("stored");
  await send({ container: "erase" });
  expect(submitted).toHaveLength(1);
  expect(replies.at(-1)).toContain("error");
});
