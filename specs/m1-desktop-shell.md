# Spec: M1 desktop shell, installer, auto-update

## Goal
Turn the dashboard into a Windows desktop app that friends install from a single `.exe`, and that prompts them to update when a new version is released. Same UI as v2; data comes from folders chosen inside the app.

## Design
- Electron main process loads `web/`. Data goes through IPC (preload `contextBridge`), not HTTP. Browser-tab mode is dropped.
- `src/projects.js` (Node) replaces `server.py`: same parsing rules (skip and count bad lines, report missing files, read only `logs/tasks.jsonl` and `logs/asset-experiments.jsonl`).
- Project folders are chosen with a native folder dialog and saved in the app's user-data folder. First run shows an empty state with "Add project folder".
- Settings page (`#/settings`, sidebar footer): Projects (add/remove), Updates (version, Check now, status), About.
- Updates: `electron-updater` with autoDownload. Check at launch and every 4 hours. When downloaded, an in-app banner: "Version x.y.z is ready" with "Restart and update" and "Later". Later installs on next quit.
- Installer: electron-builder NSIS, per-user (no admin prompt), Start menu shortcut, uninstaller. Publish target: GitHub Releases (repo name is a placeholder until the owner approves creating it).

## Acceptance criteria
1. `npm install && npm run dist` produces `dist/<name>-Setup-<ver>.exe` and `latest.yml` on this machine.
2. Installing the exe needs no admin prompt, adds a Start menu entry, and launches the app window.
3. First run shows the empty state; a folder added via the dialog appears on Home and persists after restart; removing it works.
4. Every v2 view still renders in dark and light, reduced motion still disables springs, contrast values unchanged. Screenshots of Home, Efficiency, Assets, detail, empty, Settings in both modes, checked against the brief before showing the owner.
5. `node --test` passes: parsing (missing, empty, malformed, `tokens = 0` rows), real reference logs if present, panel math (existing checks ported).
6. Security: `contextIsolation` on, `nodeIntegration` off, `sandbox` on, CSP `default-src 'self'`, navigation and new windows blocked, IPC accepts only a project index (never an arbitrary path from the UI), no network except the update check.
7. Auto-update proven end to end on this machine: build v0.1.0 and install it, serve v0.1.1 from a local test feed, see the banner, click Restart, app relaunches reporting v0.1.1. (The real GitHub release is a separate approved step.)
8. Settings Updates states all reachable and shown: up to date, checking, downloading n%, ready, error (feed unreachable).
9. Startup under 1.5 s to first card on sample data; installer size reported.
10. Repo scan: no secrets, no personal paths or IDs, no tokens. README covers install, SmartScreen first-run, adding a project, release process.

## Files
`package.json`, `main.js`, `preload.js`, `src/projects.js`, `src/updater.js`, `web/app.js` (data via `window.workbench`, Settings route, update banner), `web/lib/settings.js`, `tests/*.test.mjs`, `build/icon.ico`, `README.md`, `docs/decisions.md`. Removed: `server.py`, `tests/check.py`.

## How to verify
`node --test`; `npm run dist`; install and run the exe; Playwright (or Electron's own capture) screenshots; the local-feed update run in criterion 7; repo grep.

## Model routing
haiku: README, config, icon placeholder, packaging boilerplate. sonnet (medium): main/preload/IPC, updater, Settings UI, tests, screenshot review. Escalate one tier after one failed retry.

## Token budget
400k. Stop and report at 800k.

## Not in M1
Hooks, Agents panel, Teams, code signing, GitHub repo creation, publishing a release, macOS and Linux builds.

## Risks
- `npm install` downloads Electron and builder tooling (several hundred MB); no cost, needs network.
- Unsigned installers show SmartScreen on first install; updates after that are silent to the OS.
- If the GitHub repo is renamed after release, installed apps stop finding updates; pick the name once.
