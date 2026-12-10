# Spec: M2 Agents panel

## Goal
A live Agents panel in Kiln showing which Claude Code sessions and subagents are running or finished, with name, area, model, current task and token use, grouped by game area. Works from transcript files alone; an optional, confirmed setting adds Claude Code hooks for exact, instant status.

## What the research found (verified on this machine unless marked)
- Sessions: `~/.claude/projects/<project>/<sessionId>.jsonl`.
- Subagents: `~/.claude/projects/<project>/<sessionId>/subagents/agent-<agentId>.jsonl` plus a sibling `agent-<agentId>.meta.json`.
- `meta.json` has `agentType`, `description` (the task title), `model`, `finished` (bool), `spawnDepth`, `toolUseId`. So **transcripts alone give subagent name, task, model and running/finished**. Hooks mainly add exact timing for main sessions and instant updates.
- Transcript records carry per-message `usage` (input, output, cache creation, cache read), `message.model`, `timestamp`, `cwd`, `isSidechain`, `agentId`, and tool_use blocks (file paths for Edit/Write). They also carry account and organization IDs and full prompt text, so the parser reads an allowlist only.
- Hooks (from the official docs, via a subagent; not yet seen in a real payload): events include SessionStart, SessionEnd, SubagentStart, SubagentStop, UserPromptSubmit, Stop. They can be configured in `~/.claude/settings.json` as `{"hooks": {"<Event>": [{"hooks": [{"type": "command", "command": "...", "async": true}]}]}}`; `async: true` means Claude does not wait. Not yet read: SessionEnd's exact fields, verbatim SubagentStart/SubagentStop payloads. Verified in criterion 8.

## Design
- **Parser** (`src/agents/parse.js`, pure): turns transcript lines into agent records using an allowlist: `type, timestamp, cwd, sessionId, agentId, isSidechain, message.id, message.model, message.usage.*`, tool_use `name` and `input.file_path`, `aiTitle`. Nothing else is read into memory beyond line parsing, and nothing else is ever returned. Duplicate `message.id` usage is counted once.
- **Scanner** (`src/agents/scan.js`): polls every 2 s, stats files, reads only appended bytes (stored offsets), ignores files untouched for 24 h on first scan, handles a partial last line, survives deleted or rotated files. Matches a transcript to a Kiln project when its `cwd` is inside the project folder (case-insensitive on Windows).
- **Status**: subagent running = `meta.finished === false`; finished otherwise. Main session working = transcript written in the last 15 s (heuristic), exact with hooks on (UserPromptSubmit to Stop).
- **Areas and names**: `<project>/.workbench/areas.json` = `{"areas": [{"name": "UI", "globs": ["src/ui/**"]}]}`. An agent's area is the area with the most files it edited or wrote; ties go to the most recent. No match: "Unsorted". Default name `"<Area> Agent"` (or its `agentType` when Unsorted). Renames are saved per agent id in `<project>/.workbench/agent-names.json` (shared through git). Entries older than 30 days are pruned. A rename covers that one run; area rules are the durable way to get stable names.
- **Tokens shown**: input (including cache creation) and output; cache reads only in a tooltip.
- **UI**: sidebar entry "Agents" (tag `claude`). Page: pills Working / Done / All with counts, groups by area with counts, rows like the reference layout (name, type tag, elapsed, "Working: task", model, tokens). Home gets one card: agents working now, with a sparkline of the count sampled during this app session. Rows change group or status with a spring transition; counts animate; reduced motion respected. Rename inline (double-click or a rename button).
- **Hooks setting** (Settings > Agent tracking): toggle "Use Claude Code hooks for exact status", off by default.
  - Turning on shows a confirmation naming the file (`~/.claude/settings.json`), the six events added, that each entry runs `Kiln.exe --hook` asynchronously and never blocks Claude, what is recorded (event name, session id, agent id and type, timestamps, transcript path; never prompts or tool contents), where the backup goes, and how to undo. Buttons: Turn on, Cancel. Cancel changes nothing.
  - On yes: back up to `settings.json.kiln-backup-<timestamp>`, parse, add tagged entries, write atomically (temp file then rename). If the file does not parse, refuse and write nothing. If `disableAllHooks` is true, show a warning.
  - Off removes exactly the entries whose command contains `Kiln.exe` and `--hook`, leaving everything else.
  - The setting shows its real state: on, off, or "edited outside Kiln (entries missing)" with a Repair button.
  - `Kiln.exe --hook` runs before the single-instance lock, reads stdin, appends one allowlisted line to `%APPDATA%\Kiln\events.jsonl` (rotated at 5 MB), always exits 0 within 1 s, opens no window.

## Acceptance criteria
1. Parser tests (`node --test`) on synthetic fixtures: main session, subagent with `finished` true and false, duplicate message ids, malformed lines, partial last line, incremental read after append. A fixture containing sentinel prompt text and fake account IDs must produce output where `JSON.stringify` contains none of the sentinels.
2. On this machine, a read-only scan of the real `~/.claude/projects` lists subagents from the last 24 h with name, model and status, and the running/finished counts equal the `meta.json` flags.
3. Area matching tests: globs, tie-break, Unsorted, default names, rename persistence, pruning, a missing or invalid `areas.json` (falls back to Unsorted, never crashes).
4. UI: screenshots in dark and light of Agents (mixed), Agents with 60+ synthetic agents, Agents empty state, Home with the new card, Settings with the hooks toggle in all three states, and the confirmation dialog. Checked against the brief before showing you.
5. Live behavior test: a script appends to a synthetic transcript and flips `finished`; the UI row moves from Working to Done within one poll cycle, without reload, and the pill counts animate.
6. Settings editor tests: add to an absent file, an empty file and a file with other hooks on the same events; adding twice equals once; removing deletes only our entries; backup exists; unparsable input writes nothing; atomic write; `disableAllHooks` warning; Cancel leaves the file byte-identical; on then off restores deep-equal JSON.
7. `--hook` tests: a payload containing `prompt` and `tool_input` text produces a line with only allowlisted keys; garbage stdin and an empty stdin both exit 0; runs while the app is already open; finishes in under 1 s.
8. Real-hooks check against a throwaway settings file (`claude --settings <temp>` with one short haiku prompt, a few cents of tokens, I will ask before running it): confirms the real payload field names, fills the doc gaps above, and shows the app receiving SubagentStart/Stop. Spec is amended if the payloads differ.
9. Performance, measured here: first scan of the largest local transcript, scan tick cost with 50 files, idle CPU and memory over 5 minutes, IPC payload for 100 agents (under 200 KB).
10. Security: IPC still takes only IDs and indexes, never paths; events file only written by `--hook`; repo scan finds no personal IDs, prompt text or account IDs in fixtures or code.
11. README section: what is read, what hooks do, the file formats (`areas.json`, `agent-names.json`), and how to undo the hooks by hand.

## Files
`src/agents/{parse,scan,areas,names}.js`, `src/hooks/{settings,hook-main}.js`, `src/ipc.js` (agents and settings channels), `main.js` (`--hook` branch first), `preload.js`, `web/panels/agents.js`, `web/lib/{agents-view,dialog}.js`, `web/app.js` (Settings section, dialog), `web/app.css`, `tests/agents.*.test.mjs`, `tests/fixtures/` (synthetic), `tests/capture.js` (new views), `README.md`, `docs/decisions.md`.

## How to verify
`npm test`; read-only scan of real transcripts (criterion 2); `npm run capture`; the live-behavior script; the hooks check (criterion 8) with your OK; repo scan.

## Model routing
haiku: fixtures, README, boilerplate. sonnet (medium): parser, scanner, settings editor, UI, tests. Escalate one tier after one failed retry.

## Token budget
500k. Stop and report at 1M.

## Not in M2
Teams and sync, project-level hook files, macOS, stopping or controlling agents (read-only), AI-written agent names, cost in dollars, transcript content viewing, a new release (a version bump and release happen after you review).

## Decisions I made that you may want to change
- Hooks go in the user-level settings file (covers every project), not each game's `.claude/settings.json`.
- Renames apply to one run; area rules give durable names.
- "Tokens" excludes cache reads.
- Hooks stay off by default, since transcripts alone cover subagents.

## Risks
- A transcript for a main session has no "finished" flag, so without hooks "working" is a 15 s heuristic.
- Transcript format is Claude Code's, not a public contract; a Claude Code update can change it. The parser fails soft (skips unknown records) and tests pin the shapes I verified.
- Large transcripts: first scan reads whole files modified in the last 24 h.

## Amendments during build
- The marker is `--kiln-hook`, not `--hook`.
- Windows GUI executables get no piped stdin, so `Kiln.exe --kiln-hook` could not read the payload (measured: nothing was written). Hooks instead call `%APPDATA%\Kiln\kiln-hook.cmd`, which runs the exe in Node mode (`ELECTRON_RUN_AS_NODE=1`) on `src/hooks/hook-cli.js`. Measured about 105 ms per call through the installed app, exit 0, allowlist verified. The launcher is rewritten at every app start. Not yet verified: Claude Code's own shell running the command (criterion 8).
- The confirmation is an in-app dialog; settings changes happen in the main process through `hooks:set`.
