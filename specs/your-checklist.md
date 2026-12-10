# Your checklist (things only you can check)

Latest release: v0.2.4 (tfooio/kiln). Install it first (run the installer; SmartScreen: More info, Run anyway). Items 1 to 17 were written earlier; items 18 to 24 are new.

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

## Studio, notifications, Discord bot (new)
18. Studio tab: see which of the 6 steps show Ready for your game. Anything wrong or confusing, tell me. Try Add plugin files... on a copy of one plugin file (it must skip a duplicate and never overwrite).
19. Plugin files for friends: check each plugin's license, put the four files in a folder, send it to them yourself. Tell me where each came from so I can add links.
20. Notifications: create a Discord channel webhook, paste it under Team > Discord notifications, press Send test, then send a small task from Kiln and check the channel gets one line.
21. Money Farm: `/setup apply` and Confirm (tidies tags to New, Exploring... with colored emojis). Then `/idea new`, `/idea status`, `/idea area`, `/idea list`, `/idea archive` inside a thread. Check capitalization and layout. If commands are missing, press Save on the Interactions Endpoint URL in the Discord developer portal.
22. The Monday digest posts at 15:00 UTC to the ideas forum (first one: next Monday). Check it reads well.
23. Decide: publish the Discord bot repo to GitHub (it is local only), and add game area tags to the ideas forum.
24. Friends' first install tonight: watch for anything that confuses them (SmartScreen, adding a project folder, the Studio steps) and tell me.

## Things that need your decision
- Everything up to 0.2.4 is released.
- Whether `.workbench/areas.json` should be created for your real game (I can draft one from its folders).
- Deploy the Team relay and Trends collector (needs `npx wrangler login` once, then I can do the rest).
- Not built yet: bot admin log channel, Kiln events posted by the bot, remote control from Discord.
