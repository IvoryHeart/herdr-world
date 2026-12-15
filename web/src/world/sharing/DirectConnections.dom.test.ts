import { expect, test } from "bun:test";
import { insideIsolatedDom, pageTools } from "./shareDom.fixture";

if (
  insideIsolatedDom(
    import.meta,
    "DIRECT_CONNECTIONS_DOM",
    "direct connections in an isolated React DOM",
  )
) {
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { DirectConnectionsView } = await import("./DirectConnections");
  type Net = Parameters<typeof DirectConnectionsView>[0]["net"];
  const tools = pageTools(act);

  const manual = {
    url: "https://registry.npmjs.org/@number0/iroh-linux-x64-gnu/-/iroh-linux-x64-gnu-1.2.0.tgz",
    file: "iroh.linux-x64-gnu.node",
    sha256: "a".repeat(64),
    path: "/data/lib/iroh-1.2.0/iroh.linux-x64-gnu.node",
  };
  const net = (state: NonNullable<Net>["state"], detail: string): Net => ({
    state,
    detail,
    version: "1.2.0",
    ...(state === "unsupported" ? {} : { manual }),
  });

  async function show(shown: Net, answer: unknown = { state: "stored" }) {
    const sent: { method: string; params: Record<string, unknown> }[] = [];
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const render = (next: Net) =>
      root.render(
        h(DirectConnectionsView, {
          net: next,
          call: async (method, params) => {
            sent.push({ method, params });
            return answer;
          },
        }),
      );
    await act(async () => render(shown));
    return {
      host,
      sent,
      publish: (next: Net) => act(async () => render(next)),
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("missing: says so, offers Install as one World command, and the manual path; the status changes only when World publishes", async () => {
    const view = await show(
      net("missing", "Direct connections need iroh's library."),
    );
    expect(view.host.textContent).toContain("Not installed");
    expect(view.host.textContent).toContain("n0's free public relay");
    expect(view.host.textContent).toContain(manual.path);
    expect(view.host.textContent).toContain(manual.sha256);
    await tools.click("Install");
    expect(view.sent).toHaveLength(1);
    expect(view.sent[0]).toMatchObject({
      method: "world.command",
      params: { entity: { kind: "share_net" }, field: "install", value: "" },
    });
    expect(view.host.textContent).toContain("Not installed");
    await view.publish(net("installing", "World is downloading it."));
    expect(view.host.textContent).toContain("Installing…");
    expect(tools.button("Install")).toBeUndefined();
    await view.publish(net("ready", "Direct connections are ready."));
    expect(view.host.textContent).toContain("Ready");
    expect(view.host.textContent).not.toContain(manual.path);
    view.close();
  });

  test("a refusal shows World's own sentence", async () => {
    const view = await show(net("failed", "The download failed."), {
      state: "refused",
      detail: "Turn on sharing first: direct connections are part of sharing.",
    });
    await tools.click("Install again");
    expect(view.host.querySelector('[role="alert"]')?.textContent).toBe(
      "Turn on sharing first: direct connections are part of sharing.",
    );
    view.close();
  });

  test("unsupported: says so and offers nothing to install", async () => {
    const view = await show(
      net(
        "unsupported",
        "Direct connections aren't available on this computer.",
      ),
    );
    expect(view.host.textContent).toContain(
      "Direct connections aren't available on this computer.",
    );
    expect(view.host.querySelector("button")).toBeNull();
    expect(view.host.querySelector("details")).toBeNull();
    view.close();
  });

  test("nothing published: nothing shown", async () => {
    const view = await show(undefined);
    expect(view.host.textContent).toBe("");
    view.close();
  });
}
