# device-spoofer

A small Manifest V3 Chrome extension that gives each browser profile its own coherent device fingerprint, so sites that gate on "device" see each profile as a separate machine.

Built for Chromium browsers that load unpacked extensions — Dia, Chrome, Arc, Edge. **Manifest V3 only** (Dia dropped V2 in 1.17).

## What it changes

Both what JS sees **and** what the server receives (via `declarativeNetRequest`), kept in sync:

| Signal | How |
|---|---|
| `User-Agent` header + `navigator.userAgent` | Coherent Windows/macOS template, per-profile build digits |
| `Sec-CH-UA`, `Sec-CH-UA-Platform`, `Sec-CH-UA-Mobile` | Matches the UA template |
| `navigator.platform`, `userAgentData.platform/brands/getHighEntropyValues` | Matches the UA template (arch, platformVersion too) |
| `navigator.hardwareConcurrency`, `deviceMemory` | Picked with the template |
| `screen.*`, `devicePixelRatio` | Picked with the template (macOS → 2x) |
| WebGL `UNMASKED_VENDOR/RENDERER` | Picked with the template (e.g. `Apple M2 Pro`, `NVIDIA GeForce GTX 1650`) |
| Canvas `toDataURL` / `getImageData` | Deterministic per-profile 1-pixel noise |

The seed is stored in `localStorage.__ds_seed` (per origin, per profile); clearing site data re-rolls the identity. The background worker keeps a `declarativeNetRequest` session rule per origin matching that origin's seed, so headers and JS agree.

## Known limits

- **TLS / HTTP2 fingerprint (JA3/JA4)** — extension APIs can't change it. Different browsers/builds still differ there.
- **IP address** — unchanged.
- **`uaFullVersion`** in `getHighEntropyValues()` still reports the real full version (major matches).
- **First request to a new origin** goes out with host headers; the header rule applies from the second request onward (the content script has to load once to learn the origin's seed).
- Headless Chromium reports `HeadlessChrome` in `navigator.userAgent` to content scripts; no effect in real Dia/Chrome.

## Install (unpacked, Dia or Chrome)

1. `chrome://extensions` (in Dia: menu → Extensions).
2. Turn on **Developer mode**.
3. **Load unpacked** → pick this folder.

## Test

```sh
npm install
npx playwright install chromium
node test.mjs
```

13 assertions across two fresh profiles: UA off Linux, UA agrees with `navigator.platform` + client hints, server `User-Agent` and `Sec-CH-UA-Platform` match JS, GPU off SwiftShader, screen off default, stable across reload, canvas differs across profiles, server headers not identical across profiles, macOS template reports Apple GPU.

## Manual check

Open `https://browserleaks.com/canvas` or `https://amiunique.org` in two profiles and confirm UA, platform, screen, GPU and canvas hash all differ, while staying internally consistent (a macOS UA should report an Apple GPU).

## License

MIT
