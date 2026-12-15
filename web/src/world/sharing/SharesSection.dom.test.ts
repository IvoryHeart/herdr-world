import { expect, test } from "bun:test";
import { insideIsolatedDom, pageTools } from "./shareDom.fixture";

if (
  insideIsolatedDom(
    import.meta,
    "SHARE_PEOPLE_DOM",
    "shares in an isolated React DOM",
  )
) {
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { SharesSectionView } = await import("./SharesSection");
  const { REVOKE_NOTE } = await import("../../../../shared/shareGrants");
  const {
    accepted,
    boxInvite,
    ended,
    INVITE,
    KEY_PRINT,
    LOGIN_KEY,
    offered,
    received,
    revoked,
  } = await import("./shareGrant.fixture");
  type Commands = Parameters<typeof SharesSectionView>[0]["commands"];

  const tools = pageTools(act);
  type Sent = { verb: string; args: unknown[] };

  /** Commands that record what the section sent; `answers` refuses one, `details` adds words to one. */
  function fakeCommands(
    answers: Partial<Record<string, string>> = {},
    details: Partial<Record<string, string>> = {},
  ) {
    const sent: Sent[] = [];
    const answer = (verb: string, reply: Record<string, string> = {}) => {
      const why = answers[verb];
      const detail = details[verb];
      return why === undefined
        ? {
            reply: {
              state: "stored" as const,
              ...(detail ? { detail } : {}),
              ...reply,
            },
          }
        : { why };
    };
    const commands: Commands = {
      invite: async (...args) => {
        sent.push({ verb: "invite", args });
        return answer("invite", { invite: INVITE });
      },
      accept: async (...args) => {
        sent.push({ verb: "accept", args });
        return answer("accept");
      },
      giveKey: async (...args) => {
        sent.push({ verb: "giveKey", args });
        return answer("giveKey");
      },
      leave: async (...args) => {
        sent.push({ verb: "leave", args });
        return answer("leave");
      },
      network: async (...args) => {
        sent.push({ verb: "network", args });
        return answer("network");
      },
      scopes: async (...args) => {
        sent.push({ verb: "scopes", args });
        return answer("scopes");
      },
      revoke: async (...args) => {
        sent.push({ verb: "revoke", args });
        return answer("revoke", {
          detail: `Revoked; the container was stopped and its workspace kept. ${REVOKE_NOTE}`,
        });
      },
      invitation: async (uid) => {
        sent.push({ verb: "invitation", args: [uid] });
        return INVITE;
      },
    };
    return { commands, sent };
  }

  async function show(
    props: Partial<Parameters<typeof SharesSectionView>[0]> & {
      commands: Commands;
    },
  ) {
    const copied: string[] = [];
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const render = (next: Partial<typeof props> = {}) =>
      root.render(
        h(SharesSectionView, {
          invite: boxInvite,
          shares: [],
          pending: new Map(),
          onCopy: (text: string) => copied.push(text),
          ...props,
          ...next,
        }),
      );
    await act(async () => render());
    return {
      host,
      copied,
      /** World publishes again with these. */
      publish: (next: Partial<typeof props>) => act(async () => render(next)),
      dialog: () => document.body.querySelector('[role="dialog"]'),
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  const dialogText = () =>
    document.body.querySelector('[role="dialog"]')?.textContent ?? "";

  test("inviting names the login, starts with the safe permissions, and shows the invitation once to copy", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands });
    await tools.click("Invite a person…");
    const ticked = [
      ...document.body.querySelectorAll<HTMLInputElement>(
        '[data-field="scopes"] input',
      ),
    ].map((box) => box.checked);
    expect(ticked).toEqual([true, false, false, false]);
    expect(dialogText()).toContain("without opening the container");
    // The container's network, which the invitation carries, is said first.
    expect(dialogText()).toContain("Network: No network");
    const drive = document.body.querySelector<HTMLInputElement>(
      '[data-scope="drive:prompt"] input',
    );
    expect(drive?.disabled).toBe(true);
    await tools.click("Invite");
    expect(dialogText()).toContain("name@example.com");
    expect(sent).toEqual([]);
    await tools.type(tools.field("Their Tailscale login"), "Dev-B@example.com");
    await tools.tick(document.body.querySelector('[data-scope="join"] input'));
    await tools.tick(drive);
    await tools.click("Invite");
    expect(sent).toEqual([
      {
        verb: "invite",
        args: [
          boxInvite.targets[0],
          "dev-b@example.com",
          ["ask", "join", "drive:prompt"],
          "none",
        ],
      },
    ]);
    expect(tools.field("Invitation")?.value).toBe(INVITE);
    expect(dialogText()).toContain("This is not a secret");
    expect(dialogText()).toContain("yourself");
    await tools.click("Copy");
    expect(view.copied).toEqual([INVITE]);
    await tools.click("Done");
    expect(view.dialog()).toBeNull();
    view.close();
  });

  test("a refused invitation shows the service's sentence, such as Tailscale being signed out, and keeps what was typed", async () => {
    const why =
      "Tailscale is signed out on this computer; sign in and try again.";
    const { commands } = fakeCommands({ invite: why });
    const view = await show({ commands });
    await tools.click("Invite a person…");
    await tools.type(tools.field("Their Tailscale login"), "dev-b@example.com");
    await tools.click("Invite");
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      why,
    );
    expect(tools.field("Their Tailscale login")?.value).toBe(
      "dev-b@example.com",
    );
    expect(tools.field("Invitation")).toBeNull();
    view.close();
  });

  test("an open invitation can't be sent to a container World no longer offers", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands });
    await tools.click("Invite a person…");
    await tools.type(tools.field("Their Tailscale login"), "dev-b@example.com");
    // Another window stopped the box, then World reconnected a new one.
    await view.publish({
      invite: { targets: [], why: "Start a shared container first." },
    });
    await tools.click("Invite");
    expect(sent).toEqual([]);
    expect(
      document.body.querySelector('[role="alert"]')?.textContent,
    ).toContain("since you chose it");
    const [box] = boxInvite.targets;
    if (!box) throw new Error("no target");
    await view.publish({
      invite: { targets: [{ ...box, generation: 2 }], why: "" },
    });
    await tools.click("Invite");
    expect(sent).toEqual([]);
    view.close();
  });

  test("with no running container connected, Invite says why and is off", async () => {
    const { commands } = fakeCommands();
    const view = await show({
      commands,
      invite: { targets: [], why: "Start a shared container first." },
    });
    expect(tools.button("Invite a person…")?.hasAttribute("disabled")).toBe(
      true,
    );
    expect(view.host.textContent).toContain("Start a shared container first.");
    view.close();
  });

  test("accepting sends the pasted invitation and who it is from, and asks for both", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands });
    await tools.click("Accept an invitation…");
    // Plain words, not the invitation's own format.
    expect(tools.field("Invitation")?.getAttribute("placeholder")).toBe(
      "Paste the invitation",
    );
    await tools.click("Accept");
    expect(dialogText()).toContain("Paste the whole invitation");
    expect(sent).toEqual([]);
    await tools.type(tools.field("Invitation"), ` ${INVITE} `);
    await tools.type(tools.field("Expected from"), "Dev-A@example.com");
    await tools.click("Accept");
    expect(sent).toEqual([
      { verb: "accept", args: [INVITE, "dev-a@example.com", null] },
    ]);
    expect(view.dialog()).toBeNull();
    view.close();
  });

  test("the network an invitation carries is shown before accepting", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands });
    await tools.click("Accept an invitation…");
    expect(dialogText()).not.toContain("The container's network");
    await tools.type(
      tools.field("Invitation"),
      INVITE.replace(/none$/, "internet"),
    );
    expect(dialogText()).toContain("The container's network: Internet access");
    expect(dialogText()).toContain("only through World");
    expect(dialogText()).toContain("its tailnet");
    await tools.type(tools.field("Invitation"), INVITE);
    expect(dialogText()).toContain("The container's network: No network");
    expect(dialogText()).toContain("ask the person who shares it to copy in");
    expect(sent).toEqual([]);
    view.close();
  });

  test("the sharer changes the network from the value shown, told first that the container stops; the other person can't", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [accepted, received] });
    const rows = [...view.host.querySelectorAll("li.share-item")];
    expect(
      rows.map(
        (row) => row.querySelector('[data-field="network"]')?.textContent,
      ),
    ).toEqual(["No network", "No network"]);
    expect(rows[1]?.textContent).not.toContain("Network…");
    await tools.click("Network…");
    expect(tools.button("Change to no network")?.hasAttribute("disabled")).toBe(
      true,
    );
    expect(dialogText()).not.toContain("This stops the container");
    await tools.tick(
      document.body.querySelector(
        'input[name="share-network"][value="internet"]',
      ),
    );
    expect(dialogText()).toContain("This stops the container");
    expect(dialogText()).toContain("public addresses");
    await tools.click("Change to internet access");
    expect(sent).toEqual([{ verb: "network", args: [accepted, "internet"] }]);
    view.close();
  });

  test("a refused acceptance keeps the dialog open with the other World's sentence", async () => {
    const why = "That invitation is for someone else.";
    const { commands } = fakeCommands({ accept: why });
    const view = await show({ commands });
    await tools.click("Accept an invitation…");
    await tools.type(tools.field("Invitation"), INVITE);
    await tools.type(tools.field("Expected from"), "dev-a@example.com");
    await tools.click("Accept");
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      why,
    );
    view.close();
  });

  test("the list shows role, person, state and permissions; only the sharer of a live share can change it", async () => {
    const { commands } = fakeCommands();
    const view = await show({
      commands,
      shares: [offered, received, revoked],
    });
    const rows = [...view.host.querySelectorAll("li.share-item")];
    expect(rows.map((row) => row.getAttribute("data-share-state"))).toEqual([
      "active",
      "active",
      "revoked",
    ]);
    expect(rows[0]?.textContent).toContain(
      "You share pair-box with dev-b@example.com",
    );
    expect(rows[0]?.textContent).toContain(
      "Waiting for dev-b@example.com to accept",
    );
    expect(rows[0]?.textContent).toContain("They may: Answer questions");
    expect(rows[0]?.textContent).toContain("Revoke…");
    expect(rows[1]?.textContent).toContain(
      "Only dev-a@example.com can change this share.",
    );
    expect(rows[1]?.textContent).toContain("You may: Answer questions");
    expect(rows[1]?.textContent).not.toContain("Revoke…");
    expect(rows[2]?.textContent).toContain("Revoked");
    expect(rows[2]?.textContent).not.toContain("Permissions…");
    view.close();
  });

  test("the person invited gives a key, and sees both fingerprints and any problem", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [received] });
    await tools.click("Add login key…");
    await tools.click("Send key");
    expect(dialogText()).toContain("Never paste a private key");
    expect(sent).toEqual([]);
    await tools.type(tools.field("Your public SSH key"), LOGIN_KEY);
    await tools.click("Send key");
    expect(sent).toEqual([{ verb: "giveKey", args: [received, LOGIN_KEY] }]);
    expect(view.dialog()).toBeNull();
    view.close();

    const keyed = await show({
      commands,
      shares: [
        {
          ...received,
          login_key: KEY_PRINT,
          host_key: KEY_PRINT,
          problem: "Their World can't be reached now.",
        },
      ],
    });
    const row = keyed.host.querySelector("li.share-item")?.textContent;
    expect(row).toContain(`Login key ${KEY_PRINT}`);
    expect(row).toContain(`Container fingerprint ${KEY_PRINT}`);
    expect(row).toContain("Their World can't be reached now.");
    expect(row).toContain("Change key…");
    keyed.close();
  });

  test("leaving is confirmed, and a refusal stays in the dialog", async () => {
    const why = "This share changed since you looked; look again.";
    const { commands, sent } = fakeCommands({ leave: why });
    const view = await show({ commands, shares: [received] });
    await tools.click("Leave…");
    expect(dialogText()).not.toContain("stops the container");
    expect(sent).toEqual([]);
    await tools.click("Leave");
    expect(sent).toEqual([{ verb: "leave", args: [received] }]);
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      why,
    );
    view.close();
  });

  test("taking away the container, or leaving one that was open, says first that it stops", async () => {
    const { commands, sent } = fakeCommands();
    const open = { ...accepted, scopes: ["ask" as const, "join" as const] };
    const view = await show({ commands, shares: [open] });
    await tools.click("Permissions…");
    expect(dialogText()).not.toContain("This stops the container");
    await tools.tick(document.body.querySelector('[data-scope="join"] input'));
    expect(dialogText()).toContain("This stops the container");
    await tools.click("Save");
    expect(sent).toEqual([{ verb: "scopes", args: [open, ["ask"]] }]);
    view.close();
    const other = await show({
      commands,
      shares: [{ ...received, scopes: ["join" as const] }],
    });
    await tools.click("Leave…");
    expect(dialogText()).toContain("stops the container");
    other.close();
  });

  test("a share its sharer ended can be removed while its host is still here", async () => {
    const { commands, sent } = fakeCommands();
    const removed = { ...ended, connection_id: undefined };
    const view = await show({ commands, shares: [ended] });
    expect(tools.button("Leave…")).toBeUndefined();
    await tools.click("Remove…");
    expect(dialogText()).toContain("dev-a@example.com no longer shares");
    expect(dialogText()).not.toContain("told");
    await tools.click("Remove");
    expect(sent).toEqual([{ verb: "leave", args: [ended] }]);
    expect(view.dialog()).toBeNull();
    view.close();

    const after = await show({ commands, shares: [removed, revoked] });
    expect(tools.button("Remove…")).toBeUndefined();
    after.close();
  });

  test("what the service says after leaving or changing permissions is read before the dialog closes", async () => {
    const told = "Their World couldn't be told, so it still lists you.";
    const ran = "Programs they started in the container run on.";
    const { commands } = fakeCommands({}, { leave: told, scopes: ran });
    const view = await show({ commands, shares: [received, accepted] });
    await tools.click("Leave…");
    await tools.click("Leave");
    expect(dialogText()).toContain(told);
    expect(tools.button("Leave")).toBeUndefined();
    await tools.click("Done");
    expect(view.dialog()).toBeNull();
    await tools.click("Permissions…");
    await tools.click("Save");
    expect(dialogText()).toContain(ran);
    await tools.click("Done");
    expect(view.dialog()).toBeNull();
    view.close();
  });

  test("Show invitation reads the invitation again for a share not yet accepted", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [offered] });
    await tools.click("Show invitation");
    expect(tools.field("Invitation")?.value).toBe(INVITE);
    expect(sent).toEqual([{ verb: "invitation", args: [offered.uid] }]);
    view.close();
  });

  test("changing permissions sends the full list, refuses an empty one, and shows a refusal", async () => {
    const why = "This share changed since you looked; look again.";
    const { commands, sent } = fakeCommands({ scopes: why });
    const view = await show({ commands, shares: [accepted] });
    await tools.click("Permissions…");
    await tools.tick(document.body.querySelector('[data-scope="ask"] input'));
    expect(tools.button("Save")?.hasAttribute("disabled")).toBe(true);
    expect(dialogText()).toContain("Choose at least one permission.");
    await tools.tick(document.body.querySelector('[data-scope="ask"] input'));
    await tools.click("Save");
    expect(sent).toEqual([{ verb: "scopes", args: [accepted, ["ask"]] }]);
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      why,
    );
    view.close();
  });

  test("revoke defaults to stopping the container, always shows the note, and reports what happened", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [accepted] });
    await tools.click("Revoke…");
    expect(dialogText()).toContain(REVOKE_NOTE);
    await tools.click("Revoke");
    expect(sent).toEqual([
      { verb: "revoke", args: [accepted, { container: "archive" }] },
    ]);
    expect(dialogText()).toContain(
      "the container was stopped and its workspace kept",
    );
    expect(dialogText()).toContain(REVOKE_NOTE);
    await tools.click("Done");
    expect(view.dialog()).toBeNull();
    view.close();
  });

  test("removing the container needs its own confirmation, asked again after a change of mind", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [accepted] });
    await tools.click("Revoke…");
    const radios = document.body.querySelectorAll<HTMLInputElement>(
      '[name="share-ending"]',
    );
    await tools.tick(radios[1] ?? null);
    expect(tools.button("Revoke")?.hasAttribute("disabled")).toBe(true);
    await tools.tick(
      document.body.querySelector('[data-field="confirm-remove"] input'),
    );
    expect(tools.button("Revoke")?.hasAttribute("disabled")).toBe(false);
    await tools.tick(radios[0] ?? null);
    await tools.tick(radios[1] ?? null);
    expect(tools.button("Revoke")?.hasAttribute("disabled")).toBe(true);
    await tools.tick(
      document.body.querySelector('[data-field="confirm-remove"] input'),
    );
    await tools.click("Revoke");
    expect(sent).toEqual([
      { verb: "revoke", args: [accepted, { container: "destroy" }] },
    ]);
    view.close();
  });

  test("pending words show on the share while World has not published the change", async () => {
    const { commands } = fakeCommands();
    const view = await show({
      commands,
      shares: [accepted],
      pending: new Map([
        [JSON.stringify(["shares", accepted.uid]), "Revoking…"],
      ]),
    });
    expect(view.host.textContent).toContain("Revoking…");
    expect(tools.button("Revoke…")?.hasAttribute("disabled")).toBe(true);
    view.close();
  });
}
