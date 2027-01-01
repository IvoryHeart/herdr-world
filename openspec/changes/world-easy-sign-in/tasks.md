## 1. Sign-in

- [x] 1.1 One-time links and pairing codes with expiry, single use, wrong-code limits and rate limits; `server/src/http/sign-in.test.ts`.
- [x] 1.2 Device sessions: digests only, idle and absolute expiry, immediate sign-out, sign out all others, restart persistence, credential rotation, earlier sessions; `server/src/http/sign-in.test.ts`.
- [x] 1.3 Chosen password (Argon2id, 15–1024 characters) that signs out every device and renews the asking browser, ends open links and codes, and refuses a sign-in racing the change; recovery key stays; `server/src/http/sign-in.test.ts`, `server/src/http/sign-in-http.test.ts`.
- [x] 1.4 Request protection on every sign-in and device action, password sign-in included; `server/src/http/sign-in-http.test.ts`, `server/src/http/auth-pin.test.ts`.
- [x] 1.5 Network switch with extra listeners, published in `world.snapshot` and changed by a World command; `server/src/service/network-listeners.test.ts`, `server/src/http/sign-in-http.test.ts`, `server/src/world/world-cross-view.test.ts`.
- [x] 1.9 Open sockets re-checked per message and a one-minute device sweep; `server/src/service/listener.test.ts`, `server/src/service/http-handlers.test.ts`.
- [x] 1.6 `herdr-world open` and `herdr-world pair`; installer ends with `open`; `server/src/cli/sign-in.test.ts`, `scripts/install-herdr-world.test.ts`.
- [x] 1.7 Settings: Add a device, Devices, Password and the network switch; two browsers pair and sign out in `server/src/service/sign-in.quick.browser.test.ts`.
- [x] 1.8 Storage catalog row, capability notes, README and deployment guide.
- [x] 1.10 Test fixes: PIN Worlds accept links and codes (`server/src/http/sign-in-page.test.ts`), devices of a stand-in session key pause and return, Secure cookies behind an `https://` public origin (`server/src/http/auth.test.ts`), `--open` opens a one-time link, `pair` names the host setting, the switch warns before cutting off a network page, history shows the time; tutorial updated.

## 2. First run (#2008)

- [x] 2.1 Installer and `herdr-world open`/`pair` wait up to 30 seconds while World starts ("Starting World…"); the installer ends with how to run `herdr-world`, the `export PATH=…` line and the full path; `scripts/install-herdr-world.test.ts`, `server/src/cli/sign-in.test.ts`.
- [x] 2.2 Sign-in page: full path on the World computer, recovery key command, other ways in after too many tries, a link pasted into an open tab; wrong codes pause the code, not the address; `server/src/http/sign-in-page.test.ts`, `server/src/http/sign-in.test.ts`.
- [x] 2.3 `herdr-world open` without a screen over SSH prints the `ssh -L` line; `server/src/cli/sign-in.test.ts`.
- [x] 2.4 Saving a password keeps Devices and password open with its confirmation across the reconnect, and warns about other devices beside Save; `web/src/components/DevicesSettings.dom.test.tsx`.
- [x] 2.5 New agent with no harness installed shows the one install, sign-in, Check again step from World's harness registry; `web/src/world/HarnessReadinessSummary.test.ts`.
- [x] 2.6 Service install says plainly that World listens on the network and how to keep it local; SECURITY.md and README agree; `server/src/config/service-manager.test.ts`.
