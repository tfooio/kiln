# Spec: M2c Dispatch (send tasks to agents from Kiln)

Built after M2 and M2b. Kiln is the team's own manager: you write a task, choose where it goes, and Kiln starts or resumes a Claude Code session for it. No auto-planning manager yet (see "Later").

## Goal
From the Agents page, give a task to a new agent or a finished one, see it run, and keep a queue so work stays organized.

## Settled
- Option 1 from the chat: dispatch by hand. Kiln starts new sessions or resumes finished ones. It cannot type into a terminal session that is already open.
- Sessions run under the person's own Claude login and Pro limits. Nothing leaves their machine.
- Opt-in per project. Off until the person turns it on in Settings.

## Verified locally (Claude Code 2.1.341, `claude --help`)
`-p/--print` non-interactive run, `--output-format`, `--session-id <uuid>`, `--resume <id>`, `--model`, `--permission-mode`, `--allowedTools`, `--add-dir`, `--append-system-prompt`, `--settings`, `--max-budget-usd`. Not yet seen in a real run: the stream-json event shapes and a turn limit flag. Both are checked in criterion 1.

## Design
- **Task form** (Agents page, "New task"): text, project, area (from `.workbench/areas.json`), model (haiku, sonnet, opus; default sonnet), mode, optional name. "Follow up" on a finished agent resumes it with the new text.
- **Spawner** (`src/dispatch/run.js`): runs `claude -p <task> --session-id <uuid> --model <m> --permission-mode <mode> --append-system-prompt <rules> --output-format stream-json` in the project folder with `child_process.spawn`, no shell, arguments as an array. The task text is passed on stdin or as a single argument, never concatenated into a command line. Output is read only to detect end, exit code and errors; transcripts stay the source of the Agents page.
- **Permission modes** (per project, set in Settings):
  - `Plan only` (default): the agent proposes and writes a plan, edits nothing.
  - `Edit in project`: edits files inside the project folder; shell and network need a stated allow-list (`--allowedTools`). The default allow-list is read tools, Edit, Write, and a short list of safe commands (`git status`, `git diff`, `git log`, `rojo build`, the project's own test command).
  - `Full` is not offered in v1.
- **House rules** appended to every dispatched task: no commits or pushes, no deleting files outside the task, write a handoff note, stop at a safe checkpoint when asked. They come from a text file in the repo that teams can edit per project (`.workbench/dispatch-rules.md`).
- **Queue** (`%APPDATA%\Kiln\queue.json`): tasks are queued, run up to N at once (default 2, max 4), and are visible with status queued, running, done, failed, cancelled. The cap gate from M2b applies: when the daily cap is hit, nothing new starts.
- **Cancel**: kills the process tree Kiln started (by the pid Kiln recorded, never by name).
- **Naming**: the task's name becomes the agent's rename and is saved in `.workbench/agent-names.json`, so teammates see it too.
- **Teams later**: tasks target the person's own machine only. Sending a task to a teammate's machine is M3/B5 and needs their opt-in.

## Acceptance criteria
1. Real run with a throwaway folder and a haiku task (a few cents; I ask first): confirms the session appears on the Agents page, `--session-id` matches the transcript name, `--resume` continues the same session, and the stream-json shapes. If a flag behaves differently, the spec is amended first.
2. Spawner tests with a fake `claude` executable: arguments are exactly as built, no shell involved, task text with quotes, `&`, `;`, newlines and `%VAR%` arrives intact, exit codes and stderr surface, a missing `claude` gives a plain message.
3. Permission tests: Plan only passes the plan mode flag and no edit tools; Edit in project passes only the allow-list; a project folder outside the registered list is refused; paths from the page are never accepted (index plus fields only).
4. Queue tests: concurrency limit, ordering, cancel kills only Kiln's own child, restart marks previously running tasks as "interrupted" instead of rerunning them, cap gate blocks new starts.
5. Rename and follow-up tests: name saved and shown, resume targets the right session.
6. UI screenshots (dark and light, both themes): form, empty queue, queued, running, failed, cancelled, cap reached. Checked against the brief before showing you.
7. Safety: dispatch off by default; first enable shows a confirmation naming what agents may do; README documents modes, rules file and how to stop everything.
8. Real-world check by you: one small task on your real game in Plan only mode, then one in Edit mode.

## Files
`src/dispatch/{run,queue,rules}.js`, `src/ipc.js`, `preload.js`, `web/panels/agents.js` (form, queue, follow-up), `web/app.js` (Settings section), `tests/dispatch.*.test.mjs`, `tests/helpers/fake-claude.mjs`, `README.md`, `docs/decisions.md`.

## Model routing and budget
sonnet (medium) for spawner, queue, UI and tests; haiku for fixtures and README. Escalate one tier after one failed retry. Budget 250k, stop and report at 500k.

## Not in this spec
Auto-splitting a goal into tasks, a manager agent, sending tasks to teammates, typing into live terminal sessions, Full permission mode, dollar budgets per task.

## Later: the manager
A manager that takes a goal, proposes a task list by area, and waits for your approval before queueing it. It only adds tasks to this queue, so it needs no new machinery.

## Risks
- Edit mode can change files. Plan only is the default for that reason, and the allow-list is deliberately short.
- Headless sessions may stop to ask for a permission they lack. The queue marks those "needs input" with the reason instead of hanging.
- Fast queues drain Pro limits; the cap gate is the safety net, and it only works when M2b is on.

## Amendments during build
- Verified with the real Claude Code 2.1.341 (haiku, throwaway folder): the task can be sent on stdin; `--session-id` is honoured (the transcript and output carry that id); `--resume` continues the same session and remembers it; `--output-format stream-json --verbose` works, ending in a `result` event with `is_error`, `subtype`, `num_turns` and `permission_denials`.
- Edit mode: `--allowedTools` only adds permissions, so it does not restrict. Claude's accept-edits mode also accepted a shell redirect (`echo hi > other.txt`) inside the project, so Edit mode is "edits and simple file commands inside the project", not "edits only". Documented in the README.
- The stream also carries a `rate_limit_event` with both windows (`unifiedWindows.five_hour|seven_day.utilization` as a fraction, `resetsAt`). This is a second source for usage limits that works for dispatched sessions without the status line. Not wired in yet.
- No turn limit flag was used; the cap gate and Cancel are the brakes.
