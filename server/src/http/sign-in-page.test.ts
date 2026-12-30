import { describe, expect, test } from "bun:test";
import { createContext, runInContext } from "node:vm";
import { type HTMLButtonElement, type HTMLElement, Window } from "happy-dom";
import { SIGN_IN_HEADER } from "./sign-in";
import { renderSignInPage } from "./sign-in-page";

const SECRET = "A".repeat(43);

function signInPage(options: { pin?: boolean; hash?: string } = {}) {
  const window = new Window({
    settings: {
      disableJavaScriptEvaluation: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
    },
  });
  const document = window.document;
  document.write(
    renderSignInPage({
      returnPath: "/town",
      onThisComputer: false,
      hasPassword: true,
      pin: options.pin,
    }),
  );
  const calls: { url: string; body: unknown; headers: HeadersInit }[] = [];
  let left: () => void = () => {};
  const leaves = new Promise<void>((resolve) => {
    left = resolve;
  });
  const location = {
    hash: options.hash ?? "",
    pathname: "/login",
    search: "",
    replacements: [] as string[],
    replace(value: string) {
      this.replacements.push(value);
      left();
    },
  };
  const history = {
    replaceState(_state: unknown, _title: string, url: string) {
      location.hash = "";
      location.pathname = url;
    },
  };
  let status = 200;
  const context = createContext({
    document,
    location,
    history,
    navigator: {},
    fetch: async (url: string, init: RequestInit) => {
      calls.push({
        url,
        body: JSON.parse(String(init.body)),
        headers: init.headers!,
      });
      return new Response(null, { status });
    },
  });
  runInContext(document.querySelector("script")!.textContent, context);
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<T>(selector)!;
  return {
    $,
    calls,
    location,
    leaves,
    fail: (next: number) => {
      status = next;
    },
    use: (mode: string) => $<HTMLButtonElement>(`[data-use="${mode}"]`).click(),
    submit: (form: string) =>
      runInContext(
        `document.getElementById('${form}').onsubmit({preventDefault(){}})`,
        context,
      ) as Promise<void>,
  };
}

describe("sign-in page with a PIN", () => {
  test("asks for the PIN first, with the code and the password one tap away", async () => {
    const page = signInPage({ pin: true });
    expect(page.$("#pin-form").hidden).toBe(false);
    expect(page.$("#code-form").hidden).toBe(true);
    expect(page.$("#pw-form").hidden).toBe(true);
    expect(page.$('[data-use="pin"]').hidden).toBe(true);
    expect(page.$('[data-use="code"]').textContent).toBe("Use a 6-digit code");

    page.$<HTMLElement & { value: string }>("#pin").value = "12a";
    await page.submit("pin-form");
    expect(page.calls).toHaveLength(0);
    expect(page.$("#err").textContent).toContain("6-12 digits");

    page.$<HTMLElement & { value: string }>("#pin").value = "246813";
    await page.submit("pin-form");
    expect(page.calls[0]).toMatchObject({
      url: "/api/login/pin",
      body: { pin: "246813" },
      headers: { [SIGN_IN_HEADER]: "1" },
    });
    expect(page.location.replacements).toEqual(["/town"]);

    page.use("code");
    expect(page.$("#code-form").hidden).toBe(false);
    expect(page.$("#pin-form").hidden).toBe(true);
    expect(page.$('[data-use="pin"]').hidden).toBe(false);
    expect(page.$("#btn").getAttribute("form")).toBe("code-form");
    page.use("password");
    expect(page.$("#pw-form").hidden).toBe(false);
    expect(page.$("#pw-hint").hidden).toBe(false);
  });

  test("a one-time link signs in without asking, and leaves the address", async () => {
    const page = signInPage({ pin: true, hash: `#k=${SECRET}` });
    // The secret leaves the address before it is sent.
    expect(page.location.hash).toBe("");
    expect(page.calls[0]).toMatchObject({
      url: "/api/login/link",
      body: { secret: SECRET },
    });
    await page.leaves;
    expect(page.location.replacements).toEqual(["/town"]);
  });

  test("a wrong PIN says so and keeps the other ways", async () => {
    const page = signInPage({ pin: true });
    page.fail(401);
    page.$<HTMLElement & { value: string }>("#pin").value = "111111";
    await page.submit("pin-form");
    expect(page.$("#err").textContent).toContain("Wrong PIN");
    expect(page.location.replacements).toEqual([]);
  });
});

describe("sign-in page without a PIN", () => {
  test("has no PIN field and switches between the password and the code", () => {
    const page = signInPage();
    expect(page.$("#pin-form")).toBeNull();
    expect(page.$("#pw-form").hidden).toBe(false);
    expect(page.$('[data-use="pin"]')).toBeNull();
    page.use("code");
    expect(page.$("#code-form").hidden).toBe(false);
    expect(page.$("#pw-form").hidden).toBe(true);
    expect(page.$('[data-use="password"]').textContent).toBe("Use a password");
  });
});
