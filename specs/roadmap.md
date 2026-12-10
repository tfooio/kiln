# Roadmap and settled decisions

Order: M1 desktop shell (done, v0.1.0) -> M2 Agents panel + M2b usage limits and safe-checkpoint stop -> M3 Teams -> M4 Discord bot. Each gets its own spec and a yes before building.

## Settled
- Target: Windows only. Installer unsigned (SmartScreen warning on first install is accepted).
- Shell: Electron, installer and auto-update via electron-builder + electron-updater from GitHub Releases (public repo under the owner's account; no token in the app).
- `server.py` is replaced by Node; `web/` and the panel interface carry over.
- Agent data (M2): transcripts give subagent name, task, model and finished state on their own (verified); hooks are an optional, off-by-default Settings toggle that adds exact timing. See specs/m2-agents-panel.md. (Original wording: hooks preferred, behind a Settings toggle.) Turning it on shows a confirmation and warning that the app will edit Claude Code's `settings.json`; on yes it backs the file up and adds tagged hook entries (append-one-line-to-a-local-file, no network, never blocking). On no, or when toggled off, it removes its entries and only watches transcript files. Transcript parsing reads an allowlist of fields only (records also contain account and org IDs).
- Areas and names (M2): `.workbench/areas.json` in the game repo maps folders to areas; default agent name is "<Area> Agent"; unmatched agents go to "Unsorted"; renames are stored per agent in the repo so teammates see the same names.
- Teams (M3): called "Team" with "teammates"; a small hosted relay with invite codes carries live status; git still carries game files. Default sharing is status plus metrics. A per-project "share everything" toggle adds notes and transcripts. Keys and tokens never sync.

## Needs approval when reached
Creating the GitHub repo, pushing, publishing the first release, editing any `settings.json`, any paid service or certificate.

## Added later
- Hooks live in user-level settings (decided).
- Usage limits (M2b): daily cap as X% of the weekly limit; numbers come from the status line `rate_limits` input via a wrapper that keeps the user's own status line; at the limit agents stop at a safe checkpoint and the user is warned. See specs/m2b-usage-limits.md.
- Discord bot (M4): Cloudflare Worker via Interactions; v1 = notifications, read-only commands, idea organization, server setup; admin confirmation for destructive actions; remote control later with per-person opt-in. Master plan: specs/m4-discord-bot-master-plan.md.
- Dispatch (M2c): send tasks to agents by hand from Kiln, with a queue; the manager that splits goals comes later. See specs/m2c-dispatch.md. Order: finish M2 settings editor, then M2b usage, then M2c.
- Toolkit (M5): a page that lists and installs recommended Claude Code plugins and skills, plus export/import of a setup for hand-off. See specs/m5-toolkit.md. Awaiting your yes.
- Roblox Trends (M6): trending games and genres from Roblox's public charts, with Kiln's own history for growth and clone waves. See specs/m6-roblox-trends.md. Awaiting your yes. Send a task is now always available (no per-project switch).
- Learning loop (M7): a Lessons tab with Accept, Reject and Accept all; narrow specialist agents per area so each carries few lessons; Efficiency shows before/after. See specs/m7-learning-loop.md. Awaiting your yes. Trends (M6) shows evidence only and never claims to predict a boom.
- Status: M1, M2, M2b, M2c, M5, M6, M7 built and released (v0.2.0 plus later commits). M3 Teams drafted in specs/m3-teams.md, needs a Cloudflare login to deploy. M4 Discord bot is a separate project (specs/m4-discord-bot-master-plan.md).
