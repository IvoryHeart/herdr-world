## 1. Sign-in

- [x] 1.1 One-time links and pairing codes with expiry, single use, wrong-code limits and rate limits; `server/src/http/sign-in.test.ts`.
- [x] 1.2 Device sessions: digests only, idle and absolute expiry, immediate sign-out, sign out all others, restart persistence, credential rotation, earlier sessions; `server/src/http/sign-in.test.ts`.
- [x] 1.3 Chosen password (Argon2id) that signs out other devices; recovery key stays; `server/src/http/sign-in.test.ts`, `server/src/http/sign-in-http.test.ts`.
- [x] 1.4 Request protection on every sign-in and device action; `server/src/http/sign-in-http.test.ts`.
- [x] 1.5 Network switch with extra listeners; `server/src/service/network-listeners.test.ts`, `server/src/http/sign-in-http.test.ts`.
- [x] 1.6 `herdr-world open` and `herdr-world pair`; installer ends with `open`; `server/src/cli/sign-in.test.ts`, `scripts/install-herdr-world.test.ts`.
- [x] 1.7 Settings: Add a device, Devices, Password and the network switch; two browsers pair and sign out in `server/src/service/sign-in.quick.browser.test.ts`.
- [x] 1.8 Storage catalog row, capability notes, README and deployment guide.
