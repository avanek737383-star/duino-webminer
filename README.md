# Duino-Coin Web Miner

Browser-based Duino-Coin (DUCO) miner served locally by a small Python
server, with a WebSocket proxy (`/ws`) to the upstream DUCO pool so the
page can mine from devices that cannot reach the pool directly.

- Run: `python3 server.py` (serves `static/` on port 8095)
- Version: see `VERSION` (also shown on the page)
- Screen-awake is handled by the Service Launcher hub, not by this page:
  the miner has no screen-awake control and never arms a wake lock.
- Text is centered throughout, with labeled field cards that stay
  readable in both light and dark mode.

## Local defaults (never commit)

The mining key is not in this repo. For a deployment that should
auto-start with a saved key, create `static/local-config.js` locally
(it is gitignored):

```js
window.DUCO_DEFAULT_KEY = "your-mining-key";
```

Without that file the page still works; enter the key in the form and
it is remembered in the browser's local storage.

- v1.0.1 (Dec 15, 2026): viewport-fit=cover so the page bleeds under the home indicator (its safe-area padding now actually engages) instead of leaving a white band at the bottom.
