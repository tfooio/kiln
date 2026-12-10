# Spec: M2b Usage limits and safe-checkpoint stop

Part of M2, built after the settings editor from `m2-agents-panel.md` (it reuses the confirm, backup, atomic-write and undo machinery).

## Goal
Show the Claude Pro 5-hour and weekly limits, let each person set a daily allowance as a percentage of the weekly limit, warn as it is used, and when it is spent (or the 5-hour window is nearly full) make all running agents bring their work to a safe checkpoint and stop, then warn the user.

## Settled
- Daily cap (not a daytime window): at most X% of the weekly limit per day; the day resets at an hour the user picks. Optional active hours are a later add-on.
- Source of numbers: Claude Code's status line input, `rate_limits.five_hour` and `rate_limits.seven_day` (`used_percentage` 0 to 100, `resets_at` Unix seconds). Official, Pro and Max only, present only while a session is open and after its first response. Nothing else is read; no credentials, no unofficial endpoint, no token-based estimate.
- Kiln becomes the `statusLine` command in `~/.claude/settings.json` (user level) as a wrapper: it runs the user's original status line unchanged and records only the two windows and the time. Same confirmation, backup, atomic write and exact undo as the hooks setting.
- At the limit: all agents stop at a safe checkpoint, then the user is warned.

## Added by me (veto any)
- 5-hour trigger: stop at 95% of the 5-hour window, so Claude Code's own hard cut-off never lands mid-edit. Configurable.
- Enforcement is a separate toggle in Settings, off until turned on, because it changes how Claude Code behaves.
- Notifications at 50%, 80% and 100% of the day's allowance, and at 90% of the 5-hour window. Once per level per day.
- An "Override for today" button that lifts the stop until the next day boundary.
- "Safe checkpoint" means: no new work; finish or revert the edit in progress so files are consistent; no commits and no destructive commands; write the usual handoff note (`specs/<task>-handoff.md`); then stop.

## Design
- **Readings log** (`%APPDATA%\Kiln\usage.jsonl`): one line `{ts, five_hour:{pct,resets_at}, seven_day:{pct,resets_at}}` written by the wrapper, so history builds even when Kiln is closed. Rotated at 2 MB, 35 days kept.
- **Wrapper** (`Kiln.exe --statusline`, run in Node mode): reads stdin, runs the saved original command with the same stdin, prints its output unchanged, appends the reading, exits 0 even if the original fails. Never records anything else from stdin (it contains paths, model, costs).
- **Allowance math** (`src/usage/allowance.js`, pure): today's use = weekly % now minus weekly % at the day boundary (last reading before it; first reading of the day is flagged "partial" if none). A weekly reset mid-day resets the baseline to 0. Handles 23 and 25 hour DST days, gaps, out-of-order lines, staleness over 30 minutes. Also "on pace": weekly % used against % of the week elapsed.
- **Cap controller** (in the app): evaluates after each new reading; at thresholds raises notifications; at 100% (or 5-hour at 95%) with enforcement on, writes `%APPDATA%\Kiln\cap.flag`; removes it when the day or window resets or on override. Survives app restarts.
- **Gate** (synchronous hooks, `PreToolUse` and `UserPromptSubmit`, user-level): command is a `cmd` precheck, `if exist cap.flag` then run `Kiln.exe --gate` in Node mode. With no flag the hook costs a few milliseconds and never starts Kiln. With the flag: read-only tools are allowed; in a short grace phase Write and Edit to the handoff note are allowed; everything else is denied with a message giving the checkpoint instructions; new prompts are blocked with the reason and the reset time. All agents and subagents of that user are affected.
- **UI**: Usage page with two gauges (5-hour, weekly) with reset countdowns and "updated N min ago" (stale and no-data states), a daily allowance bar with an on-pace marker, a sparkline of recent readings, and the settings (X%, day-start hour, 5-hour threshold, notifications, enforcement, override). A Home card shows the allowance used. Amber at 80%, red at 100%. Warning banner when capped.

## Acceptance criteria
1. Wrapper tests: with a synthetic payload containing `rate_limits` it prints the original command's output byte-identical and appends one line with only the allowed fields; without `rate_limits` it appends nothing; if the original command is missing, fails or hangs, it still exits 0 quickly with empty output; the line never contains path, model or cost text from the payload. Median runtime under 150 ms over 20 runs; if missed, document the measurement and a lighter fallback before proceeding.
2. `statusLine` editor tests: absent, string-command and object forms, preserved `padding`; wrap then unwrap restores deep-equal JSON; idempotent; never double-wraps; if the user changed `statusLine` after wrapping, Off does not overwrite it and the UI says "edited outside Kiln"; Cancel leaves the file byte-identical; backup written; unparsable file writes nothing.
3. Allowance math tests: day boundary at a chosen hour, mid-day weekly reset, DST days, gaps, out-of-order and duplicate lines, partial first day, stale readings, on-pace calculation.
4. Cap controller tests: notifications fire once per level per day; flag written at 100% and at 5-hour 95% only with enforcement on; removed at reset and on override; persists across restart; a clock jump back does not re-fire.
5. Gate tests: decision function covers read-only allowed, handoff write allowed only in grace, all else denied, prompt blocked, subagent payloads treated the same, malformed stdin exits 0 without blocking. No flag: the hook command returns in under 30 ms and starts no Kiln process (measured).
6. Real-hooks check against a throwaway settings file (`claude --settings <temp>`, short haiku prompts, a few cents of tokens; I will ask first): confirms the real `rate_limits` payload shape, that a denied tool call reaches Claude as feedback, that a denied subagent tool call does too, that the agent writes the handoff and stops rather than looping. If real behavior differs the spec is amended before the feature ships.
7. UI screenshots, dark and light: no data, normal, amber, red and capped, stale, enforcement on and off, the confirmation dialogs, the capped banner. Checked against the brief before showing you.
8. Notifications: tested with a double for the OS notification (text, once-per-level); the first real one is checked by you.
9. Privacy and security: `usage.jsonl` holds only timestamps and the two windows; no network; IPC takes no paths; repo scan finds no personal data.
10. README: what is read, what is written, how limits are measured, what "safe checkpoint" means, how to undo by hand.

## Files
`src/usage/{allowance,controller,log}.js`, `src/hooks/{statusline,gate}.js`, `src/hooks/settings.js` (statusLine and gate entries), `main.js` (`--statusline`, `--gate` branches first), `src/ipc.js`, `preload.js`, `web/panels/usage.js`, `web/lib/gauge.js`, `web/app.js` and `web/app.css` (Settings section, banner), `tests/usage.*.test.mjs`, `tests/capture.js`, `README.md`, `docs/decisions.md`.

## Model routing and budget
haiku: fixtures, README. sonnet (medium): wrapper, math, controller, gate, UI, tests. Escalate one tier after one failed retry. Budget 350k, stop and report at 700k (on top of M2).

## Not in this spec
Blocking by anyone other than the user, syncing limits to teammates, dollar costs, token-based percentage estimates, Discord, active-hours windows, auto-commit.

## Risks
- A stop is best effort. A long-running command or a tool call already in progress cannot be interrupted; the gate takes effect at the next tool call or prompt.
- Whether a denied tool call makes an agent write the handoff and stop is untested until criterion 6.
- The numbers only update while a Claude Code session is open. If every session is idle, readings go stale and the page says so.
- Running the status line wrapper adds a Node-mode process start to every status refresh; measured in criterion 1.
- `statusLine` is a single slot; the wrapper depends on the original command staying runnable.

## Amendments during build
- Windows GUI executables get no stdin, so the wrapper and the gate run Kiln in Node mode through launchers (`kiln-statusline.cmd`, `kiln-gate.cmd`) rewritten at every app start. The gate launcher does the "is there a stop flag" check in batch before starting Node.
- Measured through the installed app: gate with no flag 60 to 80 ms (the 30 ms target was missed; cmd start-up dominates), with a flag about 105 ms; status line wrapper about 140 to 165 ms with the original command passed through.
- Real Claude Code check (headless, haiku, temporary settings file): with a stop flag, both tool calls (Write, Bash) were refused, the agent explained why, changed nothing and stopped. It did not try to write a handoff note because no work was in progress. Handoff-write during the grace period is covered by unit tests only.
- Not verified: the real `rate_limits` payload. The status line does not run in headless mode, so field names come from the docs and the parser is defensive (missing or malformed windows are ignored). First interactive session after turning on tracking will confirm.
- Tracking and the stop are separate settings, as are their confirmations.
