// Kiln's side of a team: join with an invite code, push allowlisted agent status while sharing is on, pull teammates' status.
const fs = require('node:fs');
const path = require('node:path');
const { sanitize } = require('./status');

const clean = (o = {}) => ({ url: typeof o.url === 'string' && /^https:\/\/[^\s]+$/.test(o.url.trim()) ? o.url.trim().replace(/\/+$/, '').slice(0, 200) : '', name: typeof o.name === 'string' ? o.name.trim().slice(0, 30) : '', sharing: o.sharing === true, joined: o.joined === true });

function createTeam({ dir, memberKeys, ownerKeys, getAgents, fetchImpl = globalThis.fetch }) {
  const file = path.join(dir, 'team.json');
  let cur; try { cur = clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { cur = clean(); }
  let cache = { members: [], at: 0, error: '' };
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(cur)); };
  async function call(method, route, token, body) {
    if (!cur.url) return { ok: false, error: 'Enter the relay URL first.' };
    try {
      const res = await fetchImpl(cur.url + route, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000) });
      const data = await res.json().catch(() => ({}));
      return res.ok ? { ok: true, data } : { ok: false, status: res.status, error: res.status === 401 ? 'The relay refused your token.' : res.status === 403 ? 'That invite code is wrong or expired.' : res.status === 409 ? 'The team is full.' : `The relay answered ${res.status}.` };
    } catch { return { ok: false, error: 'Could not reach the relay.' }; }
  }
  return {
    view: () => ({ url: cur.url, name: cur.name, sharing: cur.sharing, joined: cur.joined, isOwner: ownerKeys.has(), members: cache.members, at: cache.at, error: cache.error }),
    configure(p) { cur = clean({ ...cur, url: p?.url ?? cur.url, name: p?.name ?? cur.name }); save(); return { ok: true }; },
    setSharing(on) { cur.sharing = Boolean(on) && cur.joined; save(); return { ok: true }; },
    setOwnerToken: (t) => ownerKeys.set(t),
    async join(code) {
      if (!cur.name) return { ok: false, error: 'Choose a display name first.' };
      const r = await call('POST', '/join', null, { code: String(code ?? '').trim(), name: cur.name });
      if (!r.ok) return r;
      const k = memberKeys.set(r.data.token); if (!k.ok) return k;
      cur.joined = true; save(); return { ok: true };
    },
    invite: async () => { const t = ownerKeys.get(); if (!t) return { ok: false, error: 'Enter the owner token first.' }; const r = await call('POST', '/invite', t, {}); return r.ok ? { ok: true, code: r.data.code } : r; },
    async remove(id) { const t = ownerKeys.get(); if (!t) return { ok: false, error: 'Enter the owner token first.' }; return call('DELETE', `/member?id=${encodeURIComponent(String(id))}`, t); },
    async leave() { const t = memberKeys.get(); if (t) await call('DELETE', '/me', t); memberKeys.clear(); cur.joined = false; cur.sharing = false; cache = { members: [], at: 0, error: '' }; save(); return { ok: true }; },
    async tick() {
      const t = memberKeys.get(); if (!cur.joined || !t) return;
      if (cur.sharing) await call('POST', '/status', t, sanitize({ agents: getAgents() }));
      const r = await call('GET', '/team', t);
      cache = r.ok ? { members: r.data.members || [], at: Date.now(), error: '' } : { ...cache, error: r.error };
      if (r.status === 401) { cur.joined = false; cur.sharing = false; memberKeys.clear(); save(); }
    },
  };
}

module.exports = { createTeam };
