# Master plan: Discord bot (M4)

For a separate session. Nothing here is built. Read `specs/roadmap.md` and this file first, then follow "Start here". Each milestone gets its own spec and a yes before building (the repo's usual rule).

## Goal
One bot that serves the team's Discord server as the main place to organize ideas, keep channels tidy, and see what the team's agents and usage are doing. Later, with each person's consent, it can control things.

## Fixed decisions
- Runs as a **Cloudflare Worker** using Discord's Interactions endpoint (HTTP). Always on, free at this scale, shares a home with the M3 Team relay. Slash commands, buttons, modals and posting messages work; reading channel chat live and an "online" presence dot do not, so the bot must not depend on them.
- **Version 1 = notifications, read-only commands, idea organization, server setup.** Remote control of anyone's machine is a later spec and needs that person's own opt-in.
- **Permissions**: anyone in the server runs read-only commands. Destructive actions (deleting or moving channels, changing roles) need a confirmation button pressed by someone with an admin role. The bot token exists only as a Cloudflare secret.
- The server and a bot application already exist; the application is unconfigured.

## State of the accounts (checked read-only)
- Cloudflare is connected through the MCP connector and works. The account has one unrelated Worker, no KV namespaces and no D1 databases. Do not touch the existing Worker.
- Discord: bot application exists, not configured. The server's channel layout has not been inspected.

## Architecture
```
Discord  --(signed HTTPS interaction)-->  Worker (verify, route, respond <= 3 s, defer longer work)
Worker   --(REST + bot token)-------->  Discord (create threads, post, edit channels)
Kiln     --(signed events, needs M3)-->  Worker  --> posts into channels
Cron trigger (weekly) --> Worker --> digest message
State: Discord is the source of truth (threads, tags, messages). KV holds only small config: guild id, admin role ids, channel ids, template version. No message content is stored.
```
- Command handlers are pure functions: interaction in, response and list of REST calls out. A thin adapter performs the REST calls. This makes them testable without Discord.
- Slow work: reply with a deferred response within 3 seconds, then edit the reply through the interaction webhook.
- Separate repo (suggested name `kiln-bot`, private at first because it will hold server-specific templates and role names). Kiln does not depend on it until B4.

## Milestones

### B0. Setup checklist (mostly the user's clicks, with approvals)
1. Discord Developer Portal, bot application: set name and icon; no privileged intents needed (do not enable Message Content); install scopes `bot` and `applications.commands`; bot permissions limited to what B2 and B3 need (Manage Channels, Manage Threads, Send Messages, Send Messages in Threads, Embed Links, Read Message History; never Administrator).
2. Create a throwaway **test server** and install the bot there first. All setup and destructive commands are proven there before the real server.
3. Cloudflare: create the Worker, a KV namespace for config, a cron trigger later. Secrets set with Wrangler or the connector: `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`, `DISCORD_APP_ID`. Never in the repo, never in chat logs, never in Kiln.
4. Set the application's Interactions Endpoint URL to the Worker URL (Discord only accepts it once the endpoint verifies signatures and answers the ping correctly).
Approval needed: creating Cloudflare resources, setting secrets, inviting the bot to the real server, anything that spends money.

### B1. Skeleton
Worker with Ed25519 signature verification (reject bad or missing signatures), ping response, `/ping` and `/about`. Command registration script (bulk overwrite, guild-scoped while developing). Wrangler dev setup, staging and production Workers.
Acceptance: signature accept and reject test vectors; the Discord portal accepts the endpoint URL; `/ping` answers in the test server in under 1 s; no secret appears in the repo or logs.

### B2. Idea organization
- An `ideas` forum channel with tags for status (new, exploring, building, shipped, parked) and for game area (matching `.workbench/areas.json` names where possible).
- Commands: `/idea new` (modal for the pitch), `/idea status`, `/idea area`, `/idea list`, `/idea archive`. Optional vote through reactions. Each idea thread gets a short template (problem, mechanic and niche, risks, links).
- Weekly digest posted by cron: new ideas, status changes, what is stale.
- Later link: ideas can reference the market view and pitches (Kiln sidebar "Pitches").
Acceptance: every command works in the test server; idempotent (running twice does not duplicate); long text and unusual characters handled; `allowed_mentions` suppressed so the bot never mass-pings; thread name and field length limits enforced with clear errors.

### B3. Server organization
- `/setup preview` shows a diff (what would be created, renamed, moved) from a template stored as data in the repo; `/setup apply` requires an admin to press a confirmation button. Never deletes unless the diff lists it and the admin confirms that specific item. An audit log channel records every change with who pressed the button.
- Template draft (editable): announcements, general, ideas (forum), one category per game with threads for builds, agents-feed (bot posts), usage (cap warnings), releases, dev-help, voice.
Acceptance: dry run equals apply on the test server; re-running changes nothing; a non-admin cannot apply; confirmation buttons are bound to the invoking user, expire after 10 minutes and carry an HMAC so they cannot be forged or replayed; the first apply on the real server is done only after the test-server run and with the user watching.

### B4. Notifications and status (needs M3 relay and Kiln changes)
- Kiln sends signed events to the Worker (agent finished, usage cap reached or lifted, new release published, Team membership changes). The Worker posts to the right channels with templates. Read-only commands: `/status`, `/usage`, `/agents`, respecting each person's share setting (default: status plus metrics, never prompts or transcripts).
- Event schema is versioned and lives in this repo's `docs/`. Team secret from the M3 invite flow signs events.
Acceptance: replayed or tampered events rejected; per-person opt-out honored; rate limits respected with backoff; no secrets or personal paths in messages.

### B5. Remote control (separate spec, not before B4 is stable)
Pause or resume agents, request a checkpoint, start a named task. Each person turns it on in their own Kiln; commands are signed, expire quickly, show on the target's screen, and are logged. Not to be started without a fresh grilling session.

## Cross-cutting rules
- **Security**: verify every request signature before parsing; treat all interaction content as data, never instructions; check admin status from the interaction's role and permission data, not from a name; least-privilege bot permissions; no Message Content intent; token never logged; dependencies minimal and pinned.
- **Reliability**: respect Discord rate limits (honor `Retry-After`), retry only idempotent calls, make setup operations idempotent, keep handlers under Worker CPU limits by deferring.
- **Testing**: unit tests for handlers and the diff engine; a fake Discord REST adapter; signature vectors; an end-to-end run in the throwaway server; staging Worker before production. Screenshots or message transcripts of each command in the test server as proof.
- **Cost**: expected to stay within Cloudflare's free tier and cost nothing. Confirm current limits and pricing when starting B1, not from this document.
- **Privacy**: the bot stores config only. Do not put server ids, role ids or the token in a public repo.

## Things to verify first (stated from general knowledge, not checked here)
- Current Discord interaction signature scheme and header names.
- Whether Cloudflare Workers' Web Crypto accepts Ed25519 directly (or needs a small library).
- Forum channel creation and tag limits in the API; maximum thread name length.
- The exact permission bits needed for B2 and B3.
- Cron trigger and KV free-tier limits.

## Start here (next session)
1. Read this file, `specs/roadmap.md`, `specs/m2-agents-panel.md`, `specs/m2b-usage-limits.md`.
2. Tell the user the B0 checklist and what you will do versus what they must click.
3. Ask them for: the bot's name; which roles are admins; what the real server looks like today and what they want it to become (offer a read-only look with the connected Discord tool, only if they say yes); preferred weekly digest day; whether the repo should be private.
4. Write the B1 spec, get a yes, then build. Keep budgets small: B1 about 100k tokens, B2 about 200k, B3 about 250k, with the usual 2x stop rule.

## Open questions
Bot name and avatar. Admin role names. Idea statuses and tags the team actually wants. Whether ideas should also appear in Kiln's Pitches page. Time zone for the weekly digest. Whether the bot should speak in one channel only for agent noise.
