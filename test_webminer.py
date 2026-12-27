#!/usr/bin/env python3
"""Static checks for the Duino-Coin Web Miner page (no key values read)."""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
html = (ROOT / "static/index.html").read_text()
version = (ROOT / "VERSION").read_text().strip()
failures = []

def check(name, ok):
    print(("PASS " if ok else "FAIL ") + name)
    if not ok:
        failures.append(name)

# Removed Dec 14, 2026: badge, host line, miner-owned screen-awake
for bad in ["Tailscale Edition", "Persistent host", "Auto-Start Enabled",
            "awake-banner", "awake-toggle", "Screen Awake",
            "screenAwakeEnabled", "NoSleep", "nosleep", "wakeLock",
            "activateAwakeEngine"]:
    check(f"absent: {bad}", bad not in html)
check("no tailnet host IP in page", not re.search(r"100\.\d+\.\d+\.\d+", html))
check("nosleep library removed", not (ROOT / "static/assets/js/nosleep.min.js").exists())

# Dec 27, 2026 (Aero app-ification): no in-app name header -- the window
# title carries the name; the card grid fills the full window height and
# the page itself never scrolls (log/thread list scroll internally).
check("no in-app name header", 'class="miner-header"' not in html
      and 'id="svgContainer"' not in html and "miner-title" not in html.split("<body>")[1])
check("grid fills window height", "100dvh" in html and "stats-grid" in html
      and "flex: 1; min-height: 0" in html)
check("no page scrollbar", "body { overflow: hidden; }" in html
      and "overflow-y: auto" in html)
check("auto light/dark theme", "prefers-color-scheme: light" in html
      and "prefers-color-scheme: dark" in html
      and 'media="(prefers-color-scheme: dark)"' in html)
check("wallet row centered", "wallet-row" in html and "justify-content: center" in html)
check("wallet button present", "DUCO Web Wallet" in html)
check("elapsed chronometer present", "data-chronometer" in html and "elapsed" in html)
check("elapsed not right-aligned", "has-text-right" not in html)

# Static settings fields removed Dec 18, 2026; defaults stay hidden
for label, field in [("Username", "usernameinput"), ("Threads", "threadsinput"),
                     ("Device", "riginput"), ("Mining key", "keyinput")]:
    check(f"field removed {label}", f'id="{field}"' not in html and f">{label}</label>" not in html)
check("mining control card present", "Mining control" in html and html.count("field-card") >= 1)
check("hidden defaults present", "avanek2005" in html and "iPhone" in html and "Math.min(detected_threads, 4)" in html)
check("dark input distinct + white text",
      "#2a3852 !important" in html and "color: #ffffff !important" in html)
check("dark panel distinct from page",
      "#090d14" in html and "#151d2b" in html and "#232f47" in html)
check("no password field in UI", 'type="password"' not in html)
check("key comes from local config, not hardcoded default",
      "window.DUCO_DEFAULT_KEY" in html and "local-config.js" in html)
check("local-config gitignored",
      "static/local-config.js" in (ROOT / ".gitignore").read_text())

# Mining function preserved
for good in ["miner-form", "minebutton", "startMining", "stopMining",
             "worker-k9p2.js", "hashrate", "minerlog"]:
    check(f"mining intact: {good}", good in html)

check("page version matches VERSION", f"v{version}" in html)
check("server port 8095", "PORT = 8095" in (ROOT / "server.py").read_text())

sys.exit(1 if failures else 0)
