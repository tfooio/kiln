# Roadmap and settled decisions

Order: M1 desktop shell -> M2 Agents panel -> M3 Teams. Each gets its own spec and a yes before building.

## Settled
- Target: Windows only. Installer unsigned (SmartScreen warning on first install is accepted).
- Shell: Electron, installer and auto-update via electron-builder + electron-updater from GitHub Releases (public repo under the owner's account; no token in the app).
- `server.py` is replaced by Node; `web/` and the panel interface carry over.
- Agent data (M2): hooks are the preferred source, behind a Settings toggle. Turning it on shows a confirmation and warning that the app will edit Claude Code's `settings.json`; on yes it backs the file up and adds tagged hook entries (append-one-line-to-a-local-file, no network, never blocking). On no, or when toggled off, it removes its entries and only watches transcript files. Transcript parsing reads an allowlist of fields only (records also contain account and org IDs).
- Areas and names (M2): `.workbench/areas.json` in the game repo maps folders to areas; default agent name is "<Area> Agent"; unmatched agents go to "Unsorted"; renames are stored per agent in the repo so teammates see the same names.
- Teams (M3): called "Team" with "teammates"; a small hosted relay with invite codes carries live status; git still carries game files. Default sharing is status plus metrics. A per-project "share everything" toggle adds notes and transcripts. Keys and tokens never sync.

## Needs approval when reached
Creating the GitHub repo, pushing, publishing the first release, editing any `settings.json`, any paid service or certificate.
