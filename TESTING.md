# fc-lg-webos testing

| Layer | Tool | What | Gate |
|---|---|---|---|
| Unit / integration | Vitest + Testing Library (jsdom) | Home rails, D-pad focus, OK opens player, Back (Escape and webOS keyCode 461) restores focus, TTFF overlay. Playback engine stubbed via `PlayerFactory`. | PR |
| E2E | Playwright on Google Chrome, 1920×1080 | Launch → D-pad → play → first frame → video time advances → Back. Stream is a committed 12 s ffmpeg HLS fixture served via request interception; any other external request fails the test. | PR |
| Perf | `perf-budgets.json` | JS bundle size, >10% over measured baseline fails. | PR |
| On-device | (not yet) | Real LG TV: TTFF, memory, fps. Needs hardware + webOS CLI. | Release |

Locators: roles and accessible names only (tile labels double as Audio Guide text).
The stream fixture lives in fc-contracts (`fixtures/streams/hls`), shared with the Fire TV instrumented tests.
