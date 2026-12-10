# Kiln team relay (optional)

A free Cloudflare Worker that lets teammates see each other's agent status in Kiln. It stores only agent name, area, state and model for 5 minutes, plus each member's display name. No prompts, tasks, files, paths, tokens or account ids.

Deploy (one person, signed in to their own Cloudflare account, from this folder):
1. `npx wrangler kv namespace create TEAM` and put the id in `wrangler.toml`.
2. `npx wrangler secret put OWNER_TOKEN` and enter a long random string (20+ characters).
3. `npx wrangler deploy`.
4. In Kiln, Team: enter the worker URL and the owner token, press Invite, and give the code to a friend (valid 10 minutes, one use). They enter the URL and the code.

Limits: 20 members. Sharing is off in Kiln until each person turns it on. Rate limiting is not built in; keep the URL private.
