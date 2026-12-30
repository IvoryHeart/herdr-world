import { expect, test } from "bun:test";

/*
 * A message written from a spatial view's order waits for its agent's chat
 * and goes into that chat's message box, never anywhere else and never sent.
 */
if (process.env.CHAT_PREFILL_DOM !== "1") {
  test("a prefilled message in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, CHAT_PREFILL_DOM: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${out}\n${err}`);
    expect(code).toBe(0);
  }, 20_000);
} else {
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { chatPrefillTarget, prefillChat, useChatPrefill } = await import(
    "./chatPrefill"
  );
  const { readTerminalComposerDraft, writeTerminalComposerDraft } =
    await import("../../terminalComposer");

  const at = (terminalId: string, generation = 1) =>
    chatPrefillTarget({ connectionId: "a", generation, terminalId });
  function Chat(props: { target: string; draftKey: string }) {
    useChatPrefill(props.target, props.draftKey);
    return null;
  }
  const open = async (target: string, draftKey: string) => {
    const root = createRoot(document.createElement("div"));
    await act(async () =>
      root.render(createElement(Chat, { target, draftKey })),
    );
    return () => act(async () => root.unmount());
  };

  test("it waits for its own agent's chat, on its own generation", async () => {
    prefillChat(at("t1"), "Please look at example/shop#12.");
    const other = await open(at("t2"), "chat-t2");
    const later = await open(at("t1", 2), "chat-t1-later");
    expect(readTerminalComposerDraft("chat-t2")).toBe("");
    expect(readTerminalComposerDraft("chat-t1-later")).toBe("");
    const own = await open(at("t1"), "chat-t1");
    expect(readTerminalComposerDraft("chat-t1")).toBe(
      "Please look at example/shop#12.",
    );
    // Taken once: opening the chat again writes nothing more.
    writeTerminalComposerDraft("chat-t1", "");
    await own();
    await (await open(at("t1"), "chat-t1"))();
    expect(readTerminalComposerDraft("chat-t1")).toBe("");
    await other();
    await later();
  });

  test("an open chat takes it at once, after what is already written", async () => {
    writeTerminalComposerDraft("chat-t3", "Half a thought");
    const close = await open(at("t3"), "chat-t3");
    await act(async () => prefillChat(at("t3"), "About pilot: "));
    expect(readTerminalComposerDraft("chat-t3")).toBe(
      "Half a thought\n\nAbout pilot: ",
    );
    await close();
  });
}
