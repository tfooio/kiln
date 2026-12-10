# Kiln

A desktop dashboard for people who build Roblox games with Claude Code. It reads the logs your project already writes and shows them as independent panels: tokens per accepted feature, first-pass acceptance, escalations, test counts, and image-model ratings.

Windows only for now. Read-only: it never writes to your project.

## Install

1. Download `Kiln-Setup-<version>.exe` from the Releases page and run it.
2. Windows SmartScreen will say "Windows protected your PC" because the installer is not code-signed. Click **More info**, then **Run anyway**. This happens once, on the first install.
3. When a new version is released, Kiln downloads it in the background and shows **Restart and update**. Pick **Later** and it installs when you next quit.

## Use

1. Open Kiln and click **Add project folder**. Choose a game project folder (the one that contains `logs/`).
2. Add as many projects as you like; switch between them at the bottom of the sidebar.
3. Home shows summary cards. Click a card, or a panel in the sidebar, for detail. Esc goes back.
4. Settings has project management and update status.

Each project folder should look like this. Both files are optional; a missing one shows an empty state.

```
your-game/
  logs/
    tasks.jsonl               one JSON object per task
    asset-experiments.jsonl   one JSON object per image-generation experiment
```

Only those two files are read. Malformed lines are skipped and counted in the status strip.

## Log formats

`tasks.jsonl`:

```json
{"task": "hotbar-ui", "phase": 1, "models": {"sonnet": 4}, "effort": "medium", "escalations": 0, "tokens": 142000, "seconds": 0, "retries": 1, "passed": true, "notes": ""}
```

Optional: `tests_passed` and `tests_total` (integers) feed the test-count card.

`asset-experiments.jsonl`:

```json
{"date": "2026-11-02", "task": "menu-icons", "model": "image-model-a", "prompt": "...", "seconds": 30, "rating": 4, "notes": ""}
```

### What the metrics mean, and where data is missing

- **Tokens per accepted feature**: mean `tokens` over rows with `passed: true`. Rows with `tokens: 0` are treated as not measured and left out (the card says how many).
- **First-pass acceptance**: share of rows with `passed: true` and `retries: 0`. There is no dedicated first-pass field, so this is a proxy.
- **Escalations**: sum of `escalations`.
- **Test pass counts**: needs `tests_passed` / `tests_total`. Without them the card shows no data; free-text `notes` are never parsed.
- `tasks.jsonl` has no timestamp, so task sparklines use file order, not dates.

## Develop

```
npm install
npm start          # run from source
npm test           # parsing, panel math, security checks
npm run capture    # screenshots of every view into screenshots/ (dark, light, reduced motion)
npm run dist       # build dist/Kiln-Setup-<version>.exe (unsigned)
```

### Add a panel

1. Create `web/panels/<id>.js` exporting `{ id, nav, tag, icon, title, blurb, source, file, summary(project), detail(project, card) }`.
2. Add it to the list in `web/registry.js`. The interface is documented at the top of that file.

### Release process

1. Bump `version` in `package.json`.
2. `npm run dist`.
3. Create a GitHub release tagged `v<version>` and upload `dist/Kiln-Setup-<version>.exe`, its `.blockmap` and `dist/latest.yml`. Installed apps find updates from that release.
4. `build.publish` in `package.json` points at the repo that hosts releases. Do not rename that repo or move it to another account: installed apps would stop finding updates.

`tests/e2e-update.mjs` proves the update path on a real install: `node tests/e2e-update.mjs dist/Kiln-Setup-0.1.0.exe <feed-dir> 0.1.1`. It installs per-user, serves the newer build from a local feed, applies it, then uninstalls.

## Safety

- The window runs with context isolation and sandbox on, no Node in the page, and `default-src 'self'` as CSP. Navigation and new windows are blocked.
- The page can ask for data only by project index. Folder paths come only from the native folder dialog.
- The only network access is the update check against the release feed.
- No secrets belong in this repo. `.env` is gitignored.

## License

MIT, see `LICENSE`.
