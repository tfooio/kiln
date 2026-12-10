# Your checklist (things only you can check)

Kiln on your PC is the build from the last session (v0.1.9, unpublished). Nothing is committed, pushed or released.

## Quick checks (10 minutes)
1. **Look and feel.** Open Kiln. Is the Claude theme close enough? Settings > Appearance lets you switch Theme and Mode. Note anything that looks off.
2. **Add your game.** Settings > Add project folder > pick your game. Open Agents. You should see recent sessions and subagents grouped by area, or "Unsorted" if there is no `.workbench/areas.json`.
3. **Live subagent.** In Claude Code, in that game folder, ask for a subagent that takes a minute (for example "use a subagent to read every file in src and summarise it"). In Kiln, its card should say Working, then Done a few seconds after it ends. If it goes straight to Done, tell me.
4. **Hooks.** Settings > Agent tracking > Turn on. Read the dialog. Press Turn on. Open `~/.claude/settings.json`: six `--kiln-hook` entries appear and a `.kiln-backup-` file sits beside it. Run a short Claude Code prompt and check Agents updates instantly. Turn it off: the entries disappear and nothing else changed.

## Usage limits (needs a real session)
5. Settings > Usage limits > Track limits > Turn on. Open a normal Claude Code session, send a message, then look at Usage in Kiln. **This is the one thing I could not verify:** the real `rate_limits` data only shows up in an interactive session. If Usage says "no readings", tell me what your status line looks like.
6. Your own status line should look exactly the same as before. Turn tracking off: `statusLine` in settings is back to what it was.
7. Set the daily allowance low (for example 1%) and the day start to the current hour, turn on "Stop agents at the limit", and send a prompt once you pass it. Expected: a Windows notification, new prompts refused with a message, Override for today on the Usage page lifts it. Turn the stop off after.

## Sending tasks
8. Agents > Send a task > Turn on for one project. Send "List the folders in this project and describe them" in Plan only mode. It should appear in the queue, run, and show up as an agent. Then try Follow up on the finished session.
9. Only if you want edits: switch to Edit in project on a git-clean copy and send a tiny task. Review it with `git diff`.

## Toolkit
10. Toolkit page. Install one small plugin (Humanizer) and remove it again. Then Export my setup, send the file to a friend, and have them Import it on their PC.

## Trends, Lessons, collector (new)
11. Trends page > Turn on. Within a few seconds you should see genre bars, a phrase list and a games list from real Roblox data. Compare the top games with roblox.com/charts. Growth numbers appear after about a day of readings. Add a phrase of your own and Save.
12. Lessons tab on your real game: needs `.workbench/areas.json` (say so and I will draft one). Press Find improvements, wait a minute, review the proposals, accept one, and look at `.claude/agents/<area>.md` in the game folder. Undo last should put it back.
13. Usage: after sending any task from Kiln, the Usage page should show fresh 5-hour and weekly numbers, even without the status-line option.
14. Collector (optional): in `collector/`, follow its README with your own Cloudflare login (`npx wrangler login`), then put the URL and token under Trends > Always-on collector and press Save and sync. Untested: whether Roblox answers Cloudflare servers.

## Group (new)
15. Group page: follow the three steps on it (create an API key with group:read, group:write, universe:write for your group; paste it; enter your group id). You should see members, roles and join requests. Try Set role on a test account and check it on roblox.com, then set it back. This is the first time the code talks to the real Roblox group API, so tell me any error text.
16. Create experience: try it with a baseplate template place id, owned by you, not published, then delete it from your creations page if you do not want it.

## Team (new, needs a friend and a deployed relay)
17. Follow `relay/README.md` to deploy, then Team tab: save the owner token, press New invite code, and have a friend join with the URL and code. Turn on sharing on both PCs and check each sees the other's agents.

## Things that need your decision
- 0.2.0 is released. Later changes are committed but not released.
- Whether `.workbench/areas.json` should be created for your real game (I can draft one from its folders).
- M3 Teams (sharing agents across friends) and the Discord bot are the next big pieces.
