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
