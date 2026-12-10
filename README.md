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

## Agents

The Agents page shows Claude Code sessions and subagents for each project you add, grouped by game area.

- **What Kiln reads:** transcripts in `~/.claude/projects`. It keeps only the model, token counts, timestamps, file paths the agent edited, and the session title. Prompt text, tool output and account ids are never stored or shown.
- **Areas:** add `.workbench/areas.json` to your game: `{"areas": [{"name": "UI", "globs": ["src/ui/**"]}]}`. An agent goes to the area where it edited the most files, otherwise "Unsorted". Agents are named "<Area> Agent".
- **Renames:** click Rename on a row. Names are saved in `.workbench/agent-names.json` in the game folder, so teammates who share the repo see them, and expire after 30 days.
- **Hooks (optional, off by default):** Settings > Agent tracking. Turning it on asks first, backs up `~/.claude/settings.json`, then adds six async hooks (SessionStart, SessionEnd, SubagentStart, SubagentStop, UserPromptSubmit, Stop). They run a small launcher (`%APPDATA%\Kiln\kiln-hook.cmd`) that writes the event name, session and agent ids, agent type, time, folder and transcript path to `%APPDATA%\Kiln\events.jsonl`. Turning it off removes exactly those entries. To undo by hand, delete the hook entries whose command contains `--kiln-hook`, or restore the `settings.json.kiln-backup-*` file.
- Without hooks, "working" for a main session means its transcript changed in the last 15 seconds. Subagents use the finished flag Claude Code writes.

## Usage limits

The Usage page shows your Claude 5-hour and weekly limits and a daily allowance: the most you want to use of the weekly limit in one day.

- **Where the numbers come from:** Claude Code's status line. Turning on Settings > Usage limits > Track limits makes Kiln your `statusLine` command in `~/.claude/settings.json`. Kiln runs your existing status line unchanged and also records the time and the two percentages to `%APPDATA%\Kiln\usage.jsonl`. Nothing else from the status line payload is kept. Turning it off puts your original status line back exactly. Numbers only update while a Claude Code session is open, and the page says how old they are.
- **Daily allowance:** set a percentage of the weekly limit and the hour your day starts. Kiln notifies you at 50%, 80% and 100% of it, and at 90% of the 5-hour window.
- **Stop agents at the limit (optional, off by default):** adds two checks (PreToolUse and UserPromptSubmit) to your Claude Code settings. When the allowance is used up, or the 5-hour window passes the level you set, Kiln raises a stop. Claude Code then refuses new prompts and any tool that changes things, and tells the agent to finish or revert the edit in progress, write a handoff note and stop. A tool call already running cannot be interrupted. The Usage page has an **Override for today** button. Each check adds roughly 60-80 ms to a tool call.
- **Undo by hand:** delete the hook entries whose command contains `--kiln-gate`, and put the `statusLine` from `%APPDATA%\Kiln\statusline-original.json` back, or restore the `settings.json.kiln-backup-*` file.

## Sending tasks

On the Agents page, **Send a task** starts a Claude Code session in the project folder, using your own login and plan limits. It is always available, like a chat.

- **Modes:** *Plan only* (default) lets the agent read and propose. *Edit in project* lets it change files inside the project folder. Claude Code's accept-edits mode also lets simple file-changing shell commands run there (for example `mkdir` or `echo > file`). Use git so you can review and undo. Every dispatched session is told not to commit, push or publish.
- **Queue:** two tasks run at once. A usage stop (see Usage limits) holds new tasks. Cancel stops only processes Kiln started. If Kiln closes while a task runs, the task is marked Interrupted and is never rerun automatically.
- **Follow up:** a finished main session has a Follow up button that resumes the same session.
- **Names:** a name you give a task is saved as the agent's name for teammates too.
- The task text goes to Claude Code on stdin, never through a shell command line.

## Lessons

The Lessons tab turns your finished-task log (`logs/tasks.jsonl`) into short proposed lessons, such as "set UIListLayout before sizing children". **Find improvements** runs a cheap model (Haiku, Plan only, so it cannot edit anything) over the records. You then Accept, Reject or Edit each lesson, or Accept all.

- Lessons are per game area (from `.workbench/areas.json`). Accepting one writes it between marker lines in `.claude/agents/<area>.md`, a specialist agent file in your game folder. Text you write outside the markers is never touched, and a `.kiln-backup` copy is made. Share it with friends through git.
- Each area holds at most 12 active lessons, to keep prompts short. Retire one to make room. Rejected lessons are not proposed again. Undo reverts the last change.
- The tab shows a before/after view of the last 10 tasks either side of your first accepted lesson. It does not prove cause.
- Claude Code picks specialists by itself only loosely, so Send a task has an area picker that tells it which specialist to use.

## Team

The Team page lets friends see each other's agents. It needs a small relay: one person deploys the free Cloudflare Worker in `relay/` (see its README), sends friends its URL, and creates one-time invite codes (valid 10 minutes). Nothing is sent until you join **and** turn sharing on.

- Shared: agent name, area, working/idle/done and model, plus your display name. Never shared: prompts, tasks, files, paths, tokens, usage or account ids. The relay keeps status for 5 minutes.
- Your member token is encrypted on this PC (Windows account encryption). Leaving removes your data from the relay; the owner can remove a member, which voids their token.
- Limits: 20 members, no built-in rate limiting; keep the relay URL private.

## Group

The Group page manages your Roblox group with Roblox's official Open Cloud API, using **your own API key**. Create one at create.roblox.com/dashboard/credentials with the scopes `group:read`, `group:write` and `universe:write`, restricted to your group. Paste it into Kiln once.

- The key is encrypted with your Windows account (Electron safeStorage) and stored only on this PC. It is never shown again or sent to the page, and Kiln refuses to store it if the PC cannot encrypt. Kiln never asks for your Roblox password or login cookie.
- What Kiln can do: list members, roles and join requests; set a member's role; accept or decline requests; create a new experience (group-owned or owned by you) from a template place. Every change asks first and names the person and role.
- What Roblox does not allow through any official API, so Kiln guides you instead: editing what a role can do, creating or deleting ranks, splitting revenue, and Team Create collaborators. The guides give exact steps and open the right Roblox page.
- Requests go only to `apis.roblox.com` (plus public usernames from `users.roblox.com`). Group endpoints are marked beta by Roblox and can change.

## Trends

The Trends page shows which Roblox genres and game ideas are rising. It is **off until you turn it on**. When on, Kiln asks Roblox's public chart, search and game-detail web endpoints (hosts `apis.roblox.com` and `games.roblox.com` only) at most once every 30 minutes, with no login, no cookies and no account details. It keeps 30 days of readings in Kiln's data folder, so growth numbers need about a day of readings first.

- Genre share is the share of players across the three charts Kiln reads. It is not all of Roblox.
- Clone waves and early signals are guesses from names, genre and creation dates. The games are listed so you can judge. Nothing here predicts a hit.
- Optional: `collector/` is a free Cloudflare Worker you deploy yourself (see its README) that collects readings around the clock; Trends > Always-on collector pulls them in with a URL and token that stay on your PC.
- Turn it off or delete the stored readings on the page. These are undocumented Roblox endpoints and can change; Kiln then shows an error instead of wrong numbers.

## Studio setup
A step-by-step guide with a live checklist for connecting Claude to Roblox Studio: Rojo (install, pin to the project, project file, Studio plugin), the Studio MCP built into Studio, and the Claude connection (with a copyable command). It also lists the Studio plugins Claude can drive (Framewisp, VFX Studio, Moon Animator 2, Eclipse Animator) and whether each is installed. The check is read-only and Kiln never downloads or bundles those plugins; install them from their creators.

## Notifications (optional)
On the Team tab, paste a Discord channel webhook and Kiln posts one short line when a task you sent finishes, fails or needs input. Stored encrypted, off by default, no task text, never mentions anyone.

## Toolkit

The Toolkit page lists recommended Claude Code plugins and MCP servers (Roblox and general), shows which are installed, and installs or removes them after a confirmation. It runs Claude Code's own `claude plugin` and `claude mcp` commands, so Claude Code must be installed and signed in. Changes apply to new Claude Code sessions.

- **Only reviewed items install from the list.** The list is `src/toolkit/catalog.json` in this repo. Plugins can run code and hooks on your PC, and MCP servers run code or reach remote services, so only add ones you trust.
- **Share your setup:** *Export my setup* saves a small file of plugin ids and public sources. It never contains files, paths, tokens or secrets, and skips anything installed from a local folder. *Import a setup* shows every entry with its source. Items not in Kiln's list are unticked and marked, and only plain public plugins and https MCP servers can be imported; commands and paths in a file are always refused.
- LihFolk Vault V2 is listed by reference and installed from its own repository (CC BY 4.0, credit shown on its row).
- Your own skills in `~/.claude/skills` are not copied anywhere. Local skills are shown as a count only.

### Skill packs
Some Toolkit entries (for example Roblox Brain, 23 Roblox skills by TabooHarmony, MIT) are packs of Claude skills rather than plugins. Kiln downloads them from the original GitHub repo when you press Install, copies only skill folders into `~/.claude/skills`, never replaces a skill you already have, and Remove deletes only what it added.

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
