# Spec: dashboard v1

## Goal
Local, read-only dashboard for people who build Roblox games with Claude Code. Reads `logs/tasks.jsonl` and `logs/asset-experiments.jsonl` from one or more project folders and shows them as independent panels behind one panel interface. Roblox and Claude panels only.

## Decisions (settled)
- Stack: Python stdlib server + plain HTML/CSS/JS ES modules. No build step, no dependencies.
- Projects: `python server.py <path> [<path>...]`; fallback `dashboard.config.json` (gitignored, `.example` committed). Only the two log filenames are read. Missing file = empty state.
- Server binds 127.0.0.1 only, GET only.
- License: MIT, holder "the contributors".

## Panel interface
`web/panels/<id>.js` exports `{ id, title, summary(data) -> {value, label, series[]}, detail(data) -> element }`. `web/registry.js` lists panels; adding one = new file + one registry line. Panels never fetch themselves; the shell passes `{tasks, assets}` per project.

## v1 panels (<= 5 metrics per view)
1. Claude / Efficiency: tokens per accepted feature (rows with tokens = 0 excluded, shown as "no data" count), first-pass rate (proxy: `passed` and `retries == 0`), escalations, test pass counts (optional fields `tests_passed`, `tests_total`; "no data" if absent; notes are never parsed).
2. Roblox / Assets: asset-experiment ratings by model (mean rating, count, mean seconds).
Sparklines use file order for tasks (no timestamps) and `date` for assets.

## Acceptance criteria
1. `python server.py examples/sample` serves the UI on 127.0.0.1; no network calls leave the machine.
2. Parsing reads the real schema from `reference/` unchanged; malformed lines are skipped and counted, not fatal. Self-check script passes on the real reference logs and on fixtures: empty file, missing file, malformed line, tokens = 0 rows.
3. Overview shows one card per metric (one number + sparkline); click drills into detail with a spring transition; data updates (poll every 5 s) animate numbers/sparkline.
4. `prefers-reduced-motion` disables springs (verified by emulating the media query).
5. Light and dark mode both render; translucent materials, rounded corners, system font stack.
6. Screenshots of every view (overview, efficiency detail, assets detail, empty state) in light and dark, checked against the design brief; I list any deviations before showing you.
7. Contrast of text vs. background >= 4.5:1 in both modes.
8. Repo contains README (run, config, add a panel, data gaps), `.env.example`, `LICENSE` (MIT), `.gitignore`; grep finds no secrets, no personal IDs or paths. `examples/sample` holds synthetic data only.
9. Initial load under 100 KB transferred, first render under 300 ms on sample data.

## Files
`server.py`, `web/{index.html,app.css,app.js,registry.js}`, `web/panels/{efficiency,assets}.js`, `web/lib/{parse,spark,spring}.js`, `examples/sample/logs/*.jsonl`, `tests/check.py`, `README.md`, `.env.example`, `dashboard.config.example.json`, `LICENSE`, `.gitignore`, `docs/decisions.md`.

## How to verify
`python tests/check.py` (parsing + server smoke); Playwright screenshots, light/dark, reduced-motion emulation; manual grep for secrets/paths. You judge look and feel.

## Model routing
haiku: README, LICENSE, .gitignore, fixtures, config files. sonnet (medium): server, parsing, panels, CSS/motion, screenshots and review. Escalate one tier after one failed retry.

## Token budget
250k total. Stop and report at 500k.

## Not in v1
Asset viewer, screenshots, portfolio, market panels; Open Cloud integration; any write access; GitHub repo creation or push (will ask first).

## Optional, outside this repo (needs your OK)
Add `ts` and `tests_passed`/`tests_total` to `log_task.py` so the time axis and test counts are real data.

## Backlog (requested, not started)
- Live Agents panel: which Claude agents and subagents are running now, with model, current task and token use, fed by Claude Code hooks or transcripts. Needs its own spec (data source, live feed, privacy of transcript content). Not part of v1.
