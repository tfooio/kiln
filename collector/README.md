# Kiln trends collector (optional)

A free Cloudflare Worker that reads Roblox's public charts every 30 minutes, around the clock, so Trends has history even when Kiln is closed. Kiln pulls the snapshots from it on demand.

Deploy (from this folder, signed in to your own Cloudflare account):
1. `npx wrangler kv namespace create SNAPSHOTS` and put the id in `wrangler.toml`.
2. `npx wrangler secret put TOKEN` and enter a long random string.
3. `npx wrangler deploy`.
4. In Kiln, Trends > Always-on collector: enter the worker URL and the same token, then Sync.

Fits the free plan (48 KV writes a day). Untested: Roblox may treat Cloudflare addresses differently from a home PC. If a run fails, Kiln still works from its own readings.
