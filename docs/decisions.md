# Decisions

Newest at the bottom.

## Stack: Python stdlib server + plain JS modules
Two friends will run it, and the existing tooling around Claude Code projects is Python. No dependencies means `python server.py` works after a clone. Cost: no framework helpers; panels build DOM with a 20-line `h()` helper.

## Parsing in Python, metrics in JS
The server only normalizes files into rows (skips bad lines, reports missing files). Metrics live in the panels so a new panel never needs a server change.

## Summary returns a list of cards
A panel can contribute several metric cards (Efficiency has four), so `summary(project)` returns `Card[]` instead of one card.

## Zero tokens mean "not measured"
Real logs contain `tokens: 0` rows. Averaging them in would understate cost, so they are excluded and counted on the card.

## First-pass acceptance is a proxy
`passed && retries == 0`, because the log has no first-pass field.

## Spring motion in ~40 lines of JS
A damped spring (stiffness 170, damping 22, slightly under critical) drives view transitions, number changes and sparkline morphs. Under reduced motion it jumps to the end value.

## Local `reference/` is not committed
It holds the source project's own config and logs, which include personal context. It is gitignored; `tests/check.py` uses it only if present.

## Restyle: sidebar app shell, dark first
The owner wants a desktop-app look (sidebar, status strip, image-first review grids, filter pills). Panels become sidebar entries; Home aggregates cards. Surfaces are flat and bordered; only the sidebar is translucent. Light mode is kept and follows the OS. Done before more panels exist because a shell is hard to retrofit.

## Exits are faster than entrances
The leaving view uses a stiffer spring (480/46) so old and new text never overlap on screen.

## "Desktop app" packaging is open
The web core stays. Wrapping it (Edge/Chrome app window, pywebview, Electron or Tauri) is a separate decision.

## Desktop plan (see specs/roadmap.md)
Windows only, Electron + electron-updater via GitHub Releases, unsigned. Hooks (opt-in, confirmed, reversible) preferred over transcript watching for agent data; Teams through a small relay with invite codes. Python server replaced by Node in M1 (done).

## M1 built: Electron, IPC instead of HTTP
Data flows over IPC with a preload bridge whose calls take no paths (a security test enforces it). The UI is served from a private `app://` scheme because ES modules do not load from `file://`. `server.py` is gone.

## Update feed override for tests
`KILN_UPDATE_FEED` points the updater at a local server so the update path can be proven without a published release. It only changes where the app looks for updates.

## Capture and e2e live in tests/
`npm run capture` renders every view through the real Electron window; `tests/e2e-update.mjs` installs, updates and uninstalls a real build. Hidden Electron windows pause animation frames, so capture uses an invisible shown window.
