# Spec: M7 Learning loop (agents that improve, with you approving)

## Goal
Agents get better at your game over time without you rewriting prompts: Kiln collects what went wrong and what worked, proposes short lessons, you accept or reject them in a Lessons tab, and accepted lessons reach only the specialist agent that needs them. Kiln's Efficiency page shows whether it helped.

## Decided by you
- A separate Lessons tab with a list of proposed improvements: Accept, Reject, and Accept all.
- Fewer lessons per agent: agents are narrow specialists (one area each) so no agent has to master everything.
- Predicting which genre will boom is hard, so the Trends page (M6) shows evidence and leaves the call to people. It never claims a prediction.

## Design
- **Specialists by area**: an area in `.workbench/areas.json` (UI, Data, Models, Leaderboard ...) gets one specialist: a Claude Code subagent file `.claude/agents/<area>.md` in the game repo (name, a one-line description of when to use it, a short focus statement, and the area's accepted lessons). Kiln's Send a task can target an area, which tells Claude to use that specialist. Shared through git, so friends get the same specialists and lessons.
- **Lessons live per area**, in `.workbench/lessons/<area>.md` and are included in that specialist's file; a small common file holds the few lessons that apply everywhere. Nothing is loaded for areas an agent is not working on.
- **Capture** (no new tracking beyond what exists): task rows in `logs/tasks.jsonl` (retries, escalations, tokens, tests), handoff notes in `specs/*-handoff.md`, Kiln's dispatched task results (failed, needs input), and git history of reverted or reworked files for the area.
- **Reflect**: a retrospective task, started by you (button "Find improvements") or after N finished tasks, runs a cheap model in Plan only mode over the area's recent evidence and returns proposals as JSON: `{ area, lesson (max 200 chars), evidence (task ids, file paths), kind: "mistake"|"worked", confidence }`. Kiln validates the shape, drops duplicates and anything already covered, and caps proposals per area per run (5).
- **Lessons tab** (sidebar "Lessons", tag `claude`): grouped by area; each proposal shows the lesson, its evidence links and kind; buttons Accept, Reject, Edit; "Accept all" per area and for everything; a pill row New, Accepted, Rejected, Retired with counts. Rejected lessons are remembered so they are not proposed again.
- **Apply**: accepting writes the lesson to the area's lessons file and regenerates that specialist's file between marked lines, so hand-written text outside the markers is never touched. Atomic write, backup, undo for the last change. Nothing is applied without an Accept.
- **Keeping it lean**: a hard cap per area (default 12 active lessons); accepting past the cap asks which one to retire. Each lesson carries a date and a "used" signal (the area's tasks since acceptance); lessons with no related tasks in 30 days are suggested for retirement. The tab shows the token cost of each specialist's lessons.
- **Did it help?** Efficiency page gains a before/after view per area around each accepted lesson batch: first-pass acceptance and tokens per accepted feature for the 10 tasks before and after, with the sample size shown and a "too few tasks to say" state. No claim of cause; it is a prompt to keep or retire.

## Acceptance criteria
1. Proposal parser tests: valid JSON, extra text around it, wrong shapes, over-long lessons, duplicates of accepted or rejected ones, more than the cap: only well-formed, new proposals survive.
2. Writer tests: markers keep hand-written text; accept then undo restores byte-identical files; cap enforcement; concurrent edits detected (file changed since read gives a conflict, not an overwrite).
3. Real run (my own tokens): one retrospective on this repo's tasks with a cheap model; I report the proposals and judge their quality honestly.
4. Retirement and before/after maths tests with synthetic task logs, including too few tasks.
5. UI screenshots both themes: empty, new proposals, accept all confirmation, cap reached, retired, before/after.
6. Security: lesson text is data; it is written as plain text inside a marked block, never executed; evidence paths must stay inside the project; IPC takes ids and indexes, not paths.
7. README section and an example `.workbench/lessons` file.

## Files
`src/learn/{evidence,propose,lessons,agents-file,effect}.js`, `src/ipc.js`, `preload.js`, `web/panels/lessons.js`, `web/panels/efficiency.js` (before/after), `web/app.js`, `tests/learn.*.test.mjs`, `README.md`, `docs/decisions.md`.

## Budget
sonnet (medium) for the code; haiku for the retrospective runs by default; escalate one tier after one failed retry. 300k, stop and report at 600k.

## Not in this spec
Agents editing their own instructions without approval, automatic acceptance, cross-project lessons, training or fine-tuning, scoring individual people.

## Risks
- A bad lesson can mislead an agent until you spot it; evidence links, the per-area cap and the before/after view are the guard.
- Small samples: a project with few tasks will show "too few tasks to say" for a long time.
- The exact way Claude Code picks a subagent from its description is not guaranteed; Send a task naming the area is the reliable path.
- Lessons add tokens to every run of that specialist; the tab shows the cost.

## Amendments during build
- Built: proposal parser, lessons store (cap 12, undo, accept all), specialist-file writer with markers and backup, evidence prompt from `logs/tasks.jsonl`, effect maths, five IPC handlers, Lessons tab. 6 new tests.
- Real run: Haiku in Plan only read 3 task rows and returned 4 valid proposals, each tied to a task id. Quality judged good on this small sample.
- Simplified: before/after is project-wide, not per area, because task rows carry no area. Evidence comes only from `logs/tasks.jsonl` (handoff notes and git history are not read yet). The Send a task area picker is built (it prefixes the task with the specialist's name).
- A retrospective is queued like any task and shows on the Agents page. It runs as Plan only; denials are ignored for it.
