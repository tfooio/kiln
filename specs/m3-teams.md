# Spec: M3 Teams (built, not deployed)

## Goal
Friends who make a game together see each other's live agents, usage and task results in Kiln, without sharing accounts or game files. Git still carries the game; Kiln carries status.

## Design
- **Relay**: one small Cloudflare Worker with one Durable Object per team (or KV with short expiry for a first version). Teammates' Kiln apps push a status document every 30 s while open and pull everyone else's. No transcripts, prompts, file paths, tokens or account identifiers are sent; only the fields the Agents panel already allows (area, agent name, status, model, tokens, started time) plus a display name.
- **Invite**: the owner creates a team in Kiln and gets a one-time invite code (random, 10 minutes, single use). A joiner pastes it and receives a per-person secret stored only in their Kiln data folder. The owner can remove a teammate, which voids that secret.
- **Sharing levels per project, off by default**: Status only (agent name, area, state), plus metrics (tokens, task counts), nothing else. A teammate sees only what the owner of that status chose to send.
- **UI**: a Team tab: members with online dot, their agents grouped by area, a combined Usage glance (each person's own limits are never shown unless they opt in), and Leave team.
- **Boundaries**: usage limits stay per person; Send a task never targets another person's machine; remote control is not part of this milestone.
- **Hosting cost**: free tier of Cloudflare covers friend-sized teams. Needs the owner's Cloudflare login to deploy, same as the Trends collector.

## Acceptance criteria
1. Relay tests with a fake store: auth, invite single use and expiry, removal voids secret, payload allowlist and size cap, rate limit.
2. Client tests: only allowlisted fields leave the app; sharing off sends nothing; offline relay fails soft.
3. Two real Kiln instances on this PC (separate data folders) see each other's sample agents through a locally run Worker (`wrangler dev`).
4. UI screenshots both themes: empty, invite, members, offline.
5. README: exactly what is sent, how to leave, how to delete a team.

## Not in this spec
Chat, file sync, task hand-off between people, shared usage totals, accounts or passwords, any paid service.

## Risks
- Anything sent is on Cloudflare servers; the allowlist and the off default are the guard.
- A leaked invite code works for 10 minutes once; a leaked secret works until removed.

## Needs from you
Cloudflare login to deploy the relay, and a yes on the sharing defaults above.

## Amendments during build
- Built with KV (no Durable Objects): `relay/worker.js`, `src/team/{status,client}.js`, IPC, Team tab. 4 tests run the client against the real Worker code with a fake KV, including single-use invites, removal and sanitising.
- Only name, area, state, model and kind are shared (tokens and metrics are not, simpler than the draft's "metrics" level). Needs your Cloudflare login to deploy; nothing was deployed.
- Not built: rate limiting, and combined usage glance (each person's limits stay private).
