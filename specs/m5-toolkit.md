# Spec: M5 Toolkit (plugins, skills and MCP servers page, with install)

## Goal
A Toolkit page in Kiln that lists recommended Claude Code plugins (which carry skills, agents and commands) and MCP servers for Roblox and general Claude work, shows which are installed, and installs or removes them in one click after a confirmation. It also exports your setup so a friend can import the same list.

## Verified locally (Claude Code 2.1.341, read-only)
- Installed plugins: `~/.claude/plugins/installed_plugins.json`; enabled flags in `~/.claude/settings.json` under `enabledPlugins` (`plugin@marketplace`: true); marketplaces in `~/.claude/plugins/known_marketplaces.json` (GitHub repos or git URLs).
- The CLI can do the work: `claude plugin install <plugin>@<marketplace>`, `claude plugin uninstall|enable|disable`, `claude plugin marketplace add <repo>|remove|list`. Kiln calls these rather than editing plugin files.
- Your own loose skills in `~/.claude/skills/` (roblox-*, clerk-*, grilling) have no source repo. They cannot be installed on a friend's machine from a catalog unless they are published somewhere. Kiln lists them as "Local skills" (read-only) and flags that they need a source to be shareable.
- Your plugins today: voltagent-subagents (10 plugins), humanizer, ui-ux-pro-max, i-have-adhd, ponytail, lihfolk (a git vault), plus the official marketplace.

## Design
- **Catalog** (`src/toolkit/catalog.json`, in the repo, reviewed by hand): entries `{ id, name, blurb, tags: ["roblox"|"claude"|"design"|"agents"], plugin: "name@marketplace", marketplace: { name, source } }`. Only catalog entries can be installed from the page. The page sends an entry id; the main process builds the command. No free-text install, no paths, no shell (arguments as an array).
- **Page**: sidebar "Toolkit" (tag `claude`). Pills: All, Roblox, Claude, Installed, Not installed with counts. A row per entry: name, blurb, source, status (Installed, Enabled, Not installed), Install or Remove button. A "Local skills" section lists what is in `~/.claude/skills` read-only.
- **Install flow**: confirmation dialog naming the plugin, its source repo and the warning that plugins can run code and hooks on your PC, so only install ones you trust. On yes: `claude plugin marketplace add <source>` if needed, then `claude plugin install <plugin>@<marketplace>`; show the result or the plain error. Remove asks too. Takes effect in new Claude Code sessions (stated on the page).
- **Export and import (the hand-off)**: Export writes `kiln-toolkit.json` (plugin ids and marketplace sources only, nothing personal). Import shows every entry with its source for review, marks ones not in Kiln's catalog as "unreviewed", and installs only the ones the person ticks, after the same confirmation.
- **Updates**: reads state each time the page opens plus a refresh button. No background polling, no network except what `claude plugin` itself does.

## My decisions (veto any)
- Catalog starts with what you already use: ponytail, ui-ux-pro-max, humanizer, the voltagent plugins most useful for game work (core-dev, lang, qa-sec, dev-exp), and the official `frontend-design`, `superpowers`-style helpers if they exist in the official marketplace. I verify each id exists in the marketplace before listing it.
- `lihfolk` is in the catalog **by reference**: Kiln runs `claude plugin marketplace add` on LihFolk's own public repo (`https://github.com/lihfolk-cy/v2-vault.git`) and installs `lihfolk@lihfolk` from there, with credit ("LihFolk Vault V2", CC BY 4.0 for the plugin and notes) shown on its row. Checked: its README asks people not to repackage the skills into another kit, so Kiln never copies them anywhere.
- The loose skills in `~/.claude/skills` (roblox-*, clerk-*, notebooklm, lihfolk-stud-voxel) are symlinks to `~/.agents/skills`, i.e. installed from other people's packages, not written by you. They are not copied into any repo. They appear as a read-only list, and where the package is known the catalog can point at its original source instead.
- A repo of your own (`tfooio/kiln-toolkit`) is only worth making when you have skills you wrote yourself (the workflow rules in your CLAUDE.md, your own agents). It would be a Claude Code marketplace, and the catalog would point at it like any other. I have not created it, because I cannot tell which skills are yours and an empty public repo helps no one. Tell me which skills you wrote and I will.
- Install and remove are the only write actions. No enabling or disabling, no editing `settings.json` from this page.

## Acceptance criteria
1. Catalog test: every entry has a unique id, a valid `plugin@marketplace` string, and (checked once by a script against the real marketplace files) the plugin exists.
2. Installed-state tests on synthetic `installed_plugins.json` and `settings.json` (absent, empty, malformed, enabled false) give the right status; never throws.
3. Command-builder tests: only catalog ids resolve; arguments are an array; ids with quotes, `&`, `;`, `../` are rejected; no shell is used.
4. Real check with your OK for network use: install and remove one small plugin (humanizer) on a throwaway `--scope` or a copied config dir if the CLI supports it; otherwise on your real config with the removal verified, and the exact before and after of `installed_plugins.json` reported.
5. Export and import tests: round trip; unreviewed entries flagged; a hostile file (command-looking strings, paths) installs nothing.
6. UI screenshots, both themes: empty, mixed, installing, error, confirmation dialog, import review. Checked against the brief.
7. README section; no personal data in the catalog or fixtures.

## Files
`src/toolkit/{catalog.json,state.js,install.js}`, `src/ipc.js`, `preload.js`, `web/panels/toolkit.js` (page, not a metrics panel, so it uses a small `page` extension of the registry), `web/app.js`, `tests/toolkit.*.test.mjs`, `README.md`.

## Budget
sonnet (medium) for state, install, UI, tests; haiku for the catalog and README. 200k, stop and report at 400k.

## Not in this spec
Installing loose local skills, a public plugin store, ratings, auto-update of plugins, enabling or disabling, marketplaces not in the catalog (except through reviewed import), Discord linkage.

## Risks
- Plugins run code; the confirmation and catalog review are the guard, not a sandbox.
- `claude plugin` output formats may change between versions; Kiln relies on exit codes and re-reads the JSON state afterwards instead of parsing text.
- A friend needs Claude Code installed and logged in first; the page says so when `claude` is not found.

## MCP servers (added)
Verified locally: `claude mcp add|add-json|remove|list|get`; scopes `local`, `user`, `project`; transports stdio, http, sse; `-e KEY=value` and `-H "Header: value"` carry secrets. Your user-level `~/.claude/mcp.json` has stdio servers such as `roblox-executor`.
- **Catalog entries** gain `kind: "mcp"` with `{ name, transport, command+args (stdio) or url (http), needs: ["ROBLOX_API_KEY", ...] }`. The `needs` list names secrets or values the person must supply; the catalog never contains a value.
- **Install**: confirmation names the server, what it runs (the exact command or URL) and that an MCP server runs code or talks to a remote service with the access you give it. Needed values are typed into the dialog, passed to `claude mcp add --scope user` as separate arguments (no shell), and never written by Kiln anywhere else, logged, or shown again. Remove runs `claude mcp remove`.
- **Status**: from `claude mcp list` exit and output only as "configured", never a health claim. The page says servers load in new Claude Code sessions.
- **Export never includes secrets**: the exported entry has the name, transport, command or URL and the *names* of env vars and headers, never their values. Import asks the friend for their own values. Anything with a value-looking string in the file is dropped and reported.
- **Roblox note**: Roblox executor MCPs are in a grey area for some people. The catalog lists only servers you confirm and that the repo owner is fine with sharing; `roblox-executor` is not in the shipped catalog until you say so.
- **Criteria added**: command-builder tests for MCP (names and values with quotes, spaces, `&`, newlines, `--` prefixes pass as single arguments; a value can never become a flag); a secret-leak test (sentinel values never appear in export, logs, IPC replies or screenshots); a real install and removal of a harmless no-secret server (for example a local echo or the official docs server) with your OK for network use, with the before and after of the config reported.
- **Not in scope**: editing existing servers' settings, enabling or disabling, project-scope `.mcp.json` edits.

## Decided by you (while away)
- `roblox-executor-mcp` (and its `roblox-mcp` skill and `roblox-executor` MCP server) is private and unrelated to Kiln: never in the catalog, never in an export. The export skips any skill whose lock-file source is a local path, and any MCP server on a deny list that ships empty in the repo and is filled from the person's own settings.
- `roblox-script-builder` (yours) is also unrelated: not in the catalog or exports.
- No new repo is created. Everything shared is installed from its original public source. A repo of your own is only needed if you later want to share something you wrote.

## Amendments during build
- Verified for real in a throwaway config folder (`CLAUDE_CONFIG_DIR`), leaving the real setup untouched (12 plugins before and after): marketplace add plus plugin install of `humanizer@humanizer`, `claude mcp add --scope user --transport http cloudflare-docs <url>`, state readback, and both removals all worked.
- Catalog: 14 plugins (every id checked to exist in its marketplace) and 2 http MCP servers whose endpoints answered an MCP initialize with HTTP 200.
- MCP import is limited to https servers (stdio entries, which run commands, are always refused). Secret-bearing servers are not in the catalog, so the secret-entry dialog from the design was not needed yet.
- MCP "installed" state comes from the server names in the user config files; no health check.
- The page is a metrics-panel with one card (hidden from Home) and the list as its detail.
