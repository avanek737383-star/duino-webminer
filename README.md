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

The page has no settings fields: username, rig, threads, and key come from saved browser settings or `local-config.js` defaults.

- v1.0.1 (Dec 15, 2026): viewport-fit=cover so the page bleeds under the home indicator (its safe-area padding now actually engages) instead of leaving a white band at the bottom.

- v1.0.2 (Dec 18, 2026): removed the Username, Threads, Device, and Mining key fields; those never-changing defaults now stay hidden in saved/local config, leaving mining control and status.

- v1.0.3 (Dec 27, 2026): Aero app-ification — removed the in-app name
  header (the window title carries it, version stays as a small chip in
  the mining bar), and the stats card grid now fills the full window
  height at any size instead of ending partway down a maximized window.
  The page itself never scrolls; only the miner log and thread list
  scroll inside their cards. Light/dark still follows the system.
