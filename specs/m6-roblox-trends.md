# Spec: M6 Roblox Trends page

## Goal
A page showing what is trending on Roblox right now and which genres and game ideas are rising, with history that Kiln builds up itself, so a team can see which niche is worth making a game in. Reference: xyzinnyan.github.io/roblox-clone-waves.

## What the reference shows (read from its page; its content is script-rendered, so only its layout was visible)
Sections "Today's summary", "Top of the charts" (links to roblox.com/charts), and "Trends: games built on the same idea" with a filter (All, Same title, Same gameplay) and sorts (Most players, Growing fastest, Most games, Newest first, Highest earning (est.)). No data source or definition of a "wave" was visible.

## Verified data sources (public, no login, tested from this PC)
- Charts: `GET https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=<uuid>&device=computer&country=all` lists sorts (top-trending, up-and-coming, top-playing-now, fun-with-friends, top-revisited). `get-sort-content?sessionId=<uuid>&sortId=<id>&device=computer&country=all` returns 96 games with `universeId, rootPlaceId, name, playerCount, totalUpVotes, totalDownVotes, genreL1, contentMaturity, minimumAge`.
- Details: `GET https://games.roblox.com/v1/games?universeIds=<up to 30 ids>` adds `visits, created, updated, favoritedCount, genre, genre_l1, genre_l2, creator, maxPlayers`.
- Not available publicly: revenue. "Highest earning (est.)" is not offered; Kiln will not guess money.
- No history is offered. "Growing fastest" and any trend line come from Kiln's own snapshots.
- These endpoints are undocumented and can change. Kiln parses defensively and shows "Roblox changed something" instead of wrong numbers.

## Design
- **Fetcher** (`src/trends/fetch.js`, main process only; the page never makes requests): hosts allow-listed to `apis.roblox.com` and `games.roblox.com`; no cookies, no credentials, a plain Kiln User-Agent; about 8 requests per refresh (3 charts, 4 detail batches); at most one refresh per 30 minutes, with backoff on errors and HTTP 429.
- **Opt-in**: this is Kiln's first data network use besides update checks. The page opens with an explanation and a Turn on button; nothing is requested before that. A switch in Settings turns it off again and a button deletes the stored history.
- **History** (`%APPDATA%\Kiln\trends\<date>.jsonl`): per refresh and per game `{ts, universeId, name, players, up, down, genre, sort}`; 30 days kept; pruned on start.
- **Metrics** (pure, tested): genre share of players (sum of `playerCount` per `genreL1` over the union of charts, labelled as "players in the charts I can see", not all of Roblox); genre change vs 24 h earlier; game growth = players now vs the snapshot closest to 24 h ago (needs 24 h of history; before that the page says "collecting, X hours so far"); newest = `created` from details.
- **Clone waves** (heuristic, labelled as such): normalise names (lowercase, strip emoji, bracketed tags like "[DAY 10]" or "[UPDATE]", digits and common words such as "simulator", "tycoon"); **Same title** = equal normalised name among games with different creators; **Same gameplay** = same `genreL1` plus at least two shared distinctive words. A wave = 3 or more such games, with the oldest game marked as the original by `created`, total players, and how many appeared in the last 7 days.
- **UI** (sidebar "Trends", tag `roblox`): at most 5 cards (top genre now, fastest-rising genre, fastest-growing game, biggest new entrant, active waves). Detail: summary, charts table with sort and genre pills, waves list with the games in each. Each game links to its roblox.com page through the system browser (https only, `roblox.com` hosts only).
- **Better than the reference** (my choices): per-genre bars with day-over-day change, per-game sparklines from history, a chart picker (trending, up-and-coming, top playing), the "collecting data" state shown honestly, and a visible "last updated" time.

## Acceptance criteria
1. Fetcher tests against recorded sample responses (with an unknown shape, empty list, HTTP 429, timeout, non-JSON): never throws, backs off, only allow-listed hosts requested, no cookies.
2. Metrics tests: genre share and 24 h change on synthetic history; growth with and without enough history; name normalisation cases (emoji, "[DAY 10]", digits, case); same title vs same gameplay grouping; waves of 3 or more only; the original is the oldest by `created`.
3. Real run (my OK not needed, public read-only): one refresh from this PC, counts and the first rows compared by eye with roblox.com/charts, reported with the numbers.
4. Opt-in test: with the switch off, no request is made at all (checked by a network stub that fails the test on any call).
5. History tests: written per refresh, pruned at 30 days, a corrupt line skipped, delete button removes everything.
6. Security: the page can only ask for processed results by chart id; external links limited to https `roblox.com` URLs built from a numeric place id, never from page-supplied URLs.
7. UI screenshots (both themes): off, collecting, full, error, waves. Checked against the brief; at most 5 cards.
8. README: what is requested and when, what is stored, how to turn it off and delete it.

## Files
`src/trends/{fetch,metrics,history,names}.js`, `src/ipc.js`, `preload.js`, `web/panels/trends.js`, `web/lib/bars.js`, `web/app.js` and `web/app.css` (Settings switch), `tests/trends.*.test.mjs`, `tests/fixtures/trends-sample.json` (trimmed, no personal data), `README.md`.

## Budget
sonnet (medium) for fetcher, metrics, UI and tests; haiku for fixtures and README. 250k, stop and report at 500k.

## Not in this spec
Revenue estimates, individual player data, anything needing a Roblox login or API key, Open Cloud, Discord posting of trends (a later bot feature), other platforms, country or device selection (fixed to `all` and `computer`).

## Risks
- Undocumented endpoints can change or be rate limited; the design backs off and fails soft.
- Roblox's terms: these are the public web endpoints the website itself calls. Kiln keeps the request rate low and identifies itself. If you want to be strictly within documented APIs, the alternative is Open Cloud, which does not offer charts.
- "Same gameplay" is a heuristic and will make mistakes; the page says so and shows the games so you can judge.
- A new install has no history, so growth shows "collecting" for the first day.

## Addendum: finding a genre before it blows up (goal set by you)
Verified from this PC: more charts exist on page 2 of `get-sorts` (`top-earning`, `top-rated`, `most-popular`; rank only, no money values), and Roblox search works without login: `GET https://apis.roblox.com/search-api/omni-search?searchQuery=<words>&sessionId=<uuid>&pageType=all` returns about 40 games per query with `name, universeId, playerCount, totalUpVotes`. Rolimons is blocked by an anti-bot page (HTTP 403), so it is not a usable source.
- **Tracked phrases**: a watch list you control ("throw", "pixel", "2d", "obby" ...). Each refresh searches each phrase and stores games found, total players, and how many were created in the last 14 and 30 days (details call gives `created`).
- **Early signal** (heuristic, shown with its evidence, never as a prediction): a cluster is flagged when it has 3 or more games created within 30 days, total players rising across snapshots, and its biggest game still under a ceiling you set (default 25k players), so it is not already saturated. Score = new games in the cluster x growth of total players. The page lists the games so you can judge.
- **Phrase discovery**: new-word detection across the `up-and-coming` chart names (words that appear in 3 or more new games and were rare a week ago) suggests phrases to add to the watch list.
- **History is the asset**: nothing here works until snapshots accumulate, and Kiln only snapshots while it is open. Option: a free Cloudflare Worker with a cron trigger collects every 30 minutes around the clock and stores results (D1 or KV), shared by the whole team; Kiln and the Discord bot read from it (a post such as "new cluster: throw-X-into-Y, 4 new games in 9 days"). Untested: Roblox may treat Cloudflare addresses differently from a home PC, so this needs one real trial deploy (I would ask before creating the resources).
- Not covered by any public source: TikTok and YouTube trends, which lead Roblox charts, need API keys or scraping; a manual "idea" entry in the Discord ideas channel is the realistic stand-in.

## Amendments during build
- Built: fetcher, history, collector, metrics, service, IPC, panel, opt-in, README. 15 new tests; real refresh from this PC returned 3 charts x 96 games, 3 search phrases x 40, 311 details in 2.8 s.
- Clone waves require 3 or more distinct creators for both kinds (one creator's variants are not a wave).
- Cards: biggest genre, fastest-rising genre, fastest-growing game, clone waves, early signals (5).
- Not built yet: the always-on Cloudflare collector (needs your yes before I create resources), per-game sparklines, phrase discovery from new words, a Settings-page switch (the switch lives on the Trends page).
- Built later: `collector/` Worker (KV, cron every 30 min, token-protected) and Kiln's Sync; tested with fakes only, not deployed. Needs your Cloudflare login (`wrangler`) to deploy.
