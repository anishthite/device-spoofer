# device-spoofer

A small Manifest V3 Chrome extension that gives each browser profile its own coherent device fingerprint, so sites that gate on "device" see each profile as a separate machine.

Built for Chromium browsers that load Chrome Web Store / unpacked extensions — Dia, Chrome, Arc, Edge. **Manifest V3 only** (Dia dropped V2 in 1.17).

## What it changes

| Signal | How |
|---|---|
| `navigator.userAgent` | One of 4 coherent templates (Windows / macOS) at the real Chrome major version |
| `navigator.platform` | Matches the UA (`Win32` / `MacIntel`) |
| `navigator.userAgentData` | `platform`, `brands`, `getHighEntropyValues()` kept in sync with the UA |
| `navigator.hardwareConcurrency`, `deviceMemory` | Picked with the template |
| `screen.*` | Picked with the template |
| WebGL `UNMASKED_VENDOR/RENDERER` | Picked with the template (e.g. `Apple M2 Pro`, `NVIDIA GeForce GTX 1650`) |
| Canvas `toDataURL` / `getImageData` | Deterministic per-profile 1-pixel noise |

The seed is stored in `localStorage.__ds_seed`, so it is **per profile** and per origin, and clearing site data re-rolls the identity.

## What it can't change

- TLS / HTTP2 fingerprint (JA3/JA4) — extension APIs can't reach it.
- IP address.
- HTTP request headers beyond what the page sets (the server-side `User-Agent` header may disagree with the JS one).

If a site hashes TLS or trusts the header, this extension won't fool it; use a different browser binary or an anti-detect browser instead.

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

The test opens two fresh profiles and asserts:

- UA is no longer the host Linux UA, and agrees with `navigator.platform` and `userAgentData.platform`
- WebGL renderer is not SwiftShader
- Screen is not the default 1280×720
- The fingerprint is identical across a reload in the same profile
- Canvas differs between two profiles
- UA/GPU/screen differ between two profiles

## Manual check

Open `https://browserleaks.com/canvas` or `https://amiunique.org` in two profiles and confirm UA, platform, screen, GPU and canvas hash all differ, while staying internally consistent (a macOS UA should report an Apple GPU).

## License

MIT
