import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTmuxRuntime } from "./runtime";
import { systemScheduler } from "../service/clock";

test("isolated tmux: existing-only, non-viewer screen, second viewer size and restart", async () => {
  const root = mkdtempSync(join(tmpdir(), "world-tmux-"));
  const socket = join(root, "socket");
  const native = async (...argv: string[]) => {
    const process = Bun.spawn(["tmux", "-S", socket, ...argv], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...processEnv, TMUX: "" },
    });
    const [code, stdout, stderr] = await Promise.all([
      process.exited,
      new Response(process.stdout).text(),
      new Response(process.stderr).text(),
    ]);
    return { code, stdout, stderr };
  };
  const processEnv = process.env;
  let current = true;
  const runtime = createTmuxRuntime({
    profile: {
      id: "native-fixture",
      label: "tmux",
      type: "local",
      runtime: "tmux",
      tmux_socket_path: socket,
      enabled: true,
      auto_connect: false,
    },
    context: { generation: 1, isCurrent: () => current, reportError() {} },
    scheduler: systemScheduler,
    changed() {},
    failed() {},
  });
  let viewer: ReturnType<typeof Bun.spawn> | undefined;
  try {
    expect((await native("-N", "list-sessions")).code).not.toBe(0);
    await expect(runtime.startTransport()).rejects.toThrow("not answering");
    expect(
      (
        await native(
          "-f",
          "/dev/null",
          "new-session",
          "-d",
          "-s",
          "agents",
          "-x",
          "80",
          "-y",
          "24",
          "cat",
        )
      ).code,
    ).toBe(0);
    const version = await native("-V");
    expect(version.stdout.trim()).toMatch(/^tmux \d/);
    viewer = Bun.spawn(
      ["tmux", "-S", socket, "-C", "attach-session", "-t", "agents"],
      {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "ignore",
        env: { ...processEnv, TMUX: "", TERM: "xterm-256color" },
      },
    );
    const reader = (viewer.stdout as ReadableStream<Uint8Array>).getReader();
    let output = "";
    const until = async (pattern: RegExp) => {
      while (!pattern.test(output)) {
        const chunk = await reader.read();
        if (chunk.done)
          throw new Error("control viewer ended before acknowledgement");
        output += new TextDecoder().decode(chunk.value);
      }
      output = "";
    };
    await until(/%session-changed/);
    const input = viewer.stdin as import("bun").FileSink;
    input.write("refresh-client -C 111x37\n");
    input.flush();
    await until(/%end/);
    const size = async () =>
      (
        await native(
          "display-message",
          "-p",
          "-t",
          "%0",
          "#{pane_width}x#{pane_height}",
        )
      ).stdout.trim();
    const before = await size();
    expect(before).toBe("111x37");
    const clientsBefore = (
      await native(
        "list-clients",
        "-F",
        "#{client_width}:#{client_control_mode}:#{client_session}",
      )
    ).stdout;
    expect(clientsBefore.trim()).toBe("111:1:agents");
    await runtime.startTransport();
    await runtime.startBackground();
    expect(await size()).toBe(before);
    const observers = (await native("list-clients", "-F", "#{client_flags}"))
      .stdout;
    expect(observers).toContain("read-only");
    expect(observers).toContain("ignore-size");
    const afterAttach = (
      await native(
        "list-clients",
        "-F",
        "#{client_width}:#{client_control_mode}:#{client_session}",
      )
    ).stdout;
    const pane = (await runtime.operations.listTerminals()).panes![0]!;
    const target = pane.screen_resource as { pane: string; occupant: string };
    expect(
      (await runtime.readScreen(target.pane, target.occupant)).text,
    ).toBeString();
    expect(await size()).toBe(before);
    expect(
      (
        await native(
          "list-clients",
          "-F",
          "#{client_width}:#{client_control_mode}:#{client_session}",
        )
      ).stdout,
    ).toBe(afterAttach);
    expect((await native("kill-server")).code).toBe(0);
    await viewer.exited;
    viewer = undefined;
    expect(
      (
        await native(
          "-f",
          "/dev/null",
          "new-session",
          "-d",
          "-s",
          "replacement",
          "cat",
        )
      ).code,
    ).toBe(0);
    await expect(
      runtime.readScreen(target.pane, target.occupant),
    ).rejects.toThrow("restarted");
    current = false;
  } finally {
    await runtime.stop();
    if (viewer) {
      viewer.kill();
      await viewer.exited;
    }
    await native("kill-server");
    rmSync(root, { recursive: true, force: true });
  }
});
