# Spec: M8 Roblox Group (built)

Goal: let a person manage their group and start experiences from Kiln, and guide the parts Roblox does not expose.

Decided by you: each person sets up their own key inside Kiln, stored encrypted; do everything Roblox allows; guide the rest.

Verified from Roblox docs (create.roblox.com, read 2026-12-10): Open Cloud v2 group endpoints (get group, list roles, list memberships, assignRole/unassignRole with `group:write`, join requests list/accept/decline) and `POST /universes/v1/universes/create` (`universe:write`, optional `groupId`). Not available by API key: role permissions (read is cookie-only, no write), rank create/delete, revenue payouts, Team Create collaborators.

Built: `src/roblox/{keystore,api}.js`, IPC (`roblox:*`), `web/panels/group.js`, 7 tests (encryption at rest, no key in errors, documented paths and bodies, id validation, host allowlist). Only fixed Roblox links can be opened from the page.

Not verified: any call against the real Roblox API, because it needs your key and group. Request shapes follow the docs; the first real run may show a mismatch (for example filter syntax for memberships, which is not used). Group endpoints are beta.
