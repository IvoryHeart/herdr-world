// Minimal GoatCounter /count integration: https://www.goatcounter.com/help/pixel
// ns=true disables sessions, matching count({no_session: true}) in count.js.
(() => {
  const script = document.querySelector("script[data-site-analytics]");
  if (!script) return;
  const endpoint = script.dataset.siteAnalytics;
  const page = script.dataset.page;

  const doNotTrack = () =>
    [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack].some(
      (value) => value === "1" || value === "yes",
    );
  if (doNotTrack()) return;

  let referrer = "";
  try {
    const url = new URL(document.referrer);
    if (url.protocol === "https:" || url.protocol === "http:") {
      referrer = url.hostname;
    }
  } catch {
    // Direct visits and invalid referrers have no referring host.
  }

  const count = (path, event = false) => {
    if (doNotTrack()) return;
    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      p: path,
      r: event ? page : referrer,
      e: String(event),
      ns: "true",
    }).toString();
    // Omit credentials on both request and response, including Set-Cookie.
    // Keepalive permits counting outbound clicks without delaying navigation.
    // Cross-origin no-cors requests require the default redirect mode (follow).
    try {
      void fetch(url, {
        mode: "no-cors",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Counting is optional; a blocked counter must never break the site.
    }
  };

  count(page);
  const clicked = (event) => {
    if (
      event.button !== 0 &&
      !(event.type === "auxclick" && event.button === 1)
    )
      return;
    if (!(event.target instanceof Element)) return;
    const copy = event.target.closest("[data-copy-command]");
    if (
      copy &&
      ["homebrew", "npm", "standalone"].includes(copy.dataset.copyCommand)
    ) {
      count(`install-copy-${copy.dataset.copyCommand}`, true);
      return;
    }
    const link = event.target.closest("a[href]");
    if (!link) return;
    const url = new URL(link.href);
    if (
      url.origin === "https://github.com" &&
      /^\/IvoryHeart\/herdr-world\/releases(?:\/|$)/.test(url.pathname)
    ) {
      count(url.pathname.includes("/download/") ? "download" : "release", true);
    }
  };
  document.addEventListener("click", clicked);
  document.addEventListener("auxclick", clicked);
})();
