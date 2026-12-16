import { expect, test } from "bun:test";

const CLAUDE_TOKEN_NAME = "harness.claude.token";

if (process.env.HERDR_VAULT_DOM !== "1") {
  test("Vault tab in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, HERDR_VAULT_DOM: "1" },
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
  }, 15_000);
} else {
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { IntegrationsSettings } = await import("./IntegrationsSettings");

  test("the Vault lists a token field for each shared-run harness before any token is set", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async (input: string | URL | Request) =>
        String(input).includes("/harness-token/")
          ? Response.json({ harness: "claude", set: false })
          : Response.json({
              observedAt: 1,
              integrations: [],
              vault: {
                backend: "file",
                label: "Vault",
                detail: "No tokens",
                secrets: [],
                harnessTokens: [
                  {
                    harness: "claude",
                    label: "Claude Code token for shared runs",
                    set: false,
                  },
                ],
              },
            }),
      { preconnect: originalFetch.preconnect },
    );
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          createElement(IntegrationsSettings, { agents: () => null }),
        ),
      );
      // The row for Claude's shared-run token, found by its Vault name.
      const row = [...host.querySelectorAll<HTMLElement>("[data-secret]")].find(
        (element) => element.dataset.secret === CLAUDE_TOKEN_NAME,
      )!;
      expect(row.textContent).toContain("Claude Code token for shared runs");
      expect(
        row.querySelector('input[type="password"][aria-label="Token"]'),
      ).not.toBeNull();
      expect(host.textContent).not.toContain("Holds no tokens");
    } finally {
      await act(async () => root.unmount());
      host.remove();
      globalThis.fetch = originalFetch;
    }
  });

  test("opened at the Vault (a share's missing-token help links there), the Vault tab is the one shown", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async () =>
        Response.json({
          observedAt: 1,
          integrations: [],
          vault: {
            backend: "file",
            label: "Vault",
            detail: "No tokens",
            secrets: [],
            harnessTokens: [],
          },
        }),
      { preconnect: originalFetch.preconnect },
    );
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          createElement(IntegrationsSettings, {
            agents: () => null,
            focus: "vault",
          }),
        ),
      );
      expect(
        host
          .querySelector('[role="tab"][aria-selected="true"]')
          ?.getAttribute("data-kind"),
      ).toBe("vault");
    } finally {
      await act(async () => root.unmount());
      host.remove();
      globalThis.fetch = originalFetch;
    }
  });
}
