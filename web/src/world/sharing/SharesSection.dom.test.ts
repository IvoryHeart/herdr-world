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
    asking,
    boxInvite,
    ended,
    INVITE,
    joining,
    KEY_PRINT,
    LOGIN_KEY,
    offered,
    PERSON_PRINT,
    received,
    revoked,
    SHARER_PRINT,
  } = await import("./shareGrant.fixture");
  type Commands = Parameters<typeof SharesSectionView>[0]["commands"];

  const tools = pageTools(act);
  type Sent = { verb: string; args: unknown[] };

  /** A second link, as invite again answers. */
  const AGAIN = INVITE.replace(/\.a{52}\./, `.${"b".repeat(52)}.`);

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
      inviteAgain: async (...args) => {
        sent.push({ verb: "inviteAgain", args });
        return answer("inviteAgain", { invite: AGAIN });
      },
      answer: async (...args) => {
        sent.push({ verb: "answer", args });
        return answer("answer");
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

  test("inviting asks for no person, starts with the safe permissions, and shows the one-time link once to copy", async () => {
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
    expect(dialogText()).not.toMatch(/tailscale|login/i);
    expect(dialogText()).toContain("you choose Allow");
    await tools.tick(document.body.querySelector('[data-scope="join"] input'));
    await tools.tick(drive);
    await tools.click("Invite");
    expect(sent).toEqual([
      {
        verb: "invite",
        args: [boxInvite.targets[0], ["ask", "join", "drive:prompt"], "none"],
      },
    ]);
    expect(tools.field("Invitation link")?.value).toBe(INVITE);
    expect(dialogText()).toContain("World shows it only now");
    expect(dialogText()).toContain("you still choose Allow");
    expect(dialogText()).toContain("n0's free public relay");
    expect(dialogText()).toContain("end-to-end encrypted");
    await tools.click("Copy");
    expect(view.copied).toEqual([INVITE]);
    await tools.click("Done");
    expect(view.dialog()).toBeNull();
    view.close();
  });

  test("a refused invitation shows the service's sentence and keeps what was chosen", async () => {
    const why = "World's direct connection is not ready; try again shortly.";
    const { commands } = fakeCommands({ invite: why });
    const view = await show({ commands });
    await tools.click("Invite a person…");
    await tools.tick(document.body.querySelector('[data-scope="join"] input'));
    await tools.click("Invite");
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      why,
    );
    expect(
      document.body.querySelector<HTMLInputElement>('[data-scope="join"] input')
        ?.checked,
    ).toBe(true);
    expect(tools.field("Invitation link")).toBeNull();
    view.close();
  });

  test("an open invitation can't be sent to a container World no longer offers", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands });
    await tools.click("Invite a person…");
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

  test("joining sends only the pasted link, shows whose World it is, and says the sharer still allows it", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands });
    await tools.click("Join with a link…");
    expect(tools.field("Invitation link")?.getAttribute("placeholder")).toBe(
      "Paste the link they sent you",
    );
    expect(dialogText()).not.toMatch(/tailscale|login key|expected from/i);
    expect(dialogText()).toContain("still has to allow it");
    await tools.click("Join");
    expect(dialogText()).toContain("whole invitation link");
    expect(sent).toEqual([]);
    await tools.type(tools.field("Invitation link"), ` ${INVITE} `);
    expect(dialogText()).toContain(`From World ${SHARER_PRINT}`);
    await tools.click("Join");
    expect(sent).toEqual([{ verb: "accept", args: [INVITE] }]);
    expect(view.dialog()).toBeNull();
    view.close();
  });

  test("a link that opened World opens Join filled in, and sends nothing until Join", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, joining: INVITE });
    expect(tools.field("Invitation link")?.value).toBe(INVITE);
    expect(dialogText()).toContain(`From World ${SHARER_PRINT}`);
    expect(sent).toEqual([]);
    await tools.click("Join");
    expect(sent).toEqual([{ verb: "accept", args: [INVITE] }]);
    view.close();
  });

  test("the network a link carries is shown before joining", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands });
    await tools.click("Join with a link…");
    expect(dialogText()).not.toContain("The container's network");
    await tools.type(
      tools.field("Invitation link"),
      INVITE.replace(/none$/, "internet"),
    );
    expect(dialogText()).toContain("The container's network: Internet access");
    expect(dialogText()).toContain("only through World");
    await tools.type(tools.field("Invitation link"), INVITE);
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

  test("a refused join keeps the dialog open with the other World's sentence", async () => {
    const why = "That invitation was already used or has expired.";
    const { commands } = fakeCommands({ accept: why });
    const view = await show({ commands });
    await tools.click("Join with a link…");
    await tools.type(tools.field("Invitation link"), INVITE);
    await tools.click("Join");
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
      "You share pair-box with the person you invite",
    );
    expect(rows[0]?.textContent).toContain(
      "Invitation sent; waiting for them to open it",
    );
    expect(rows[0]?.textContent).toContain("They may: Answer questions");
    expect(rows[0]?.textContent).toContain("Revoke…");
    expect(rows[1]?.textContent).toContain(
      `Only Dev A (World ${SHARER_PRINT}) can change this share.`,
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
    expect(dialogText()).toContain(
      `Dev A (World ${SHARER_PRINT}) no longer shares`,
    );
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

  test("Invite again makes a new link at the revision shown and shows it once", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [offered] });
    expect(tools.button("Show invitation")).toBeUndefined();
    await tools.click("Invite again…");
    expect(dialogText()).toContain("stops working");
    expect(sent).toEqual([]);
    await tools.click("Make a new link");
    expect(sent).toEqual([{ verb: "inviteAgain", args: [offered] }]);
    expect(tools.field("Invitation link")?.value).toBe(AGAIN);
    await tools.click("Copy");
    expect(view.copied).toEqual([AGAIN]);
    await tools.click("Done");
    expect(view.dialog()).toBeNull();
    view.close();
    const done = await show({ commands, shares: [accepted] });
    expect(tools.button("Invite again…")).toBeUndefined();
    done.close();
  });

  test("a World that opened the link waits for Allow or Deny, sent at the revision shown", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [asking] });
    const row = view.host.querySelector("li.share-item")?.textContent ?? "";
    expect(row).toContain(
      `Dev B (World ${PERSON_PRINT}) wants to join container pair-box`,
    );
    await tools.click("Allow");
    await tools.click("Deny");
    expect(sent).toEqual([
      { verb: "answer", args: [asking, true] },
      { verb: "answer", args: [asking, false] },
    ]);
    view.close();
    const quiet = await show({ commands, shares: [offered] });
    expect(tools.button("Allow")).toBeUndefined();
    quiet.close();
  });

  test("a refused Allow shows the service's sentence", async () => {
    const why = "This share changed since you looked; look again.";
    const { commands } = fakeCommands({ answer: why });
    const view = await show({ commands, shares: [asking] });
    await tools.click("Allow");
    expect(view.host.querySelector('[role="alert"]')?.textContent).toBe(why);
    view.close();
  });

  test("the person who joined waits for the sharer, and may stop waiting with leave", async () => {
    const { commands, sent } = fakeCommands();
    const view = await show({ commands, shares: [joining] });
    const row = view.host.querySelector("li.share-item")?.textContent ?? "";
    expect(row).toContain(`Waiting for Dev A (World ${SHARER_PRINT}) to allow`);
    expect(tools.button("Add login key…")).toBeUndefined();
    await tools.click("Stop waiting…");
    await tools.click("Stop waiting");
    expect(sent).toEqual([{ verb: "leave", args: [joining] }]);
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
