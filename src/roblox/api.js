// Roblox Open Cloud client for groups and experience creation. One allowed host for the key; ids are validated numbers; errors never contain the key.
const HOST = 'apis.roblox.com';
const id = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0) throw new Error('bad id'); return n; };
const last = (p) => String(p ?? '').split('/').pop();
const fail = (status, detail = '') => ({ ok: false, status, error: (status === 401 ? 'Roblox did not accept the API key.' : status === 403 ? 'The key lacks permission for this. Check its scopes and that it is allowed on this group.' : status === 404 ? 'Roblox could not find that.' : status === 429 ? 'Roblox says too many requests. Wait a minute.' : `Roblox answered with an error (${status}).`) + (detail ? ` Roblox says: ${detail}` : '') });

function createApi({ keystore, fetchImpl = globalThis.fetch }) {
  async function call(method, pathAndQuery, body) {
    const key = keystore.get(); if (!key) return { ok: false, error: 'Add your Roblox API key first.' };
    try {
      const res = await fetchImpl(`https://${HOST}${pathAndQuery}`, { method, headers: { 'x-api-key': key, accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000) });
      if (!res.ok) { // Roblox's own reason (e.g. which scope is missing) is what makes a 403 fixable; strip anything that looks like the key
        let detail = ''; try { const b = await res.json(); detail = String(b?.message || b?.error || b?.code || '').replace(/\s+/g, ' ').slice(0, 200); } catch { /* no body */ }
        if (detail.includes(key)) detail = '';
        return fail(res.status, detail);
      }
      let data = null; try { data = await res.json(); } catch { /* empty body */ }
      return { ok: true, data };
    } catch { return { ok: false, error: 'Could not reach Roblox.' }; }
  }
  const g = (x) => `/cloud/v2/groups/${id(x)}`;
  return {
    async group(gid) { const r = await call('GET', g(gid)); return r.ok ? { ok: true, group: { id: id(gid), name: String(r.data?.displayName ?? ''), members: r.data?.memberCount ?? null, owner: r.data?.owner ?? null, locked: Boolean(r.data?.locked) } } : r; },
    async roles(gid) { const r = await call('GET', `${g(gid)}/roles?maxPageSize=50`); return r.ok ? { ok: true, roles: (r.data?.groupRoles || []).map((x) => ({ id: id(last(x.path)), name: String(x.displayName ?? ''), rank: x.rank ?? 0, members: x.memberCount ?? null })).sort((a, b) => b.rank - a.rank) } : r; },
    async members(gid, pageToken) { const r = await call('GET', `${g(gid)}/memberships?maxPageSize=100${pageToken ? `&pageToken=${encodeURIComponent(String(pageToken).slice(0, 500))}` : ''}`);
      return r.ok ? { ok: true, next: r.data?.nextPageToken || null, members: (r.data?.groupMemberships || []).map((m) => ({ membership: last(m.path), userId: Number(last(m.user)) || null, roleId: Number(last(m.role)) || null })) } : r; },
    async requests(gid) { const r = await call('GET', `${g(gid)}/join-requests?maxPageSize=20`); return r.ok ? { ok: true, requests: (r.data?.groupJoinRequests || []).map((x) => ({ id: last(x.path), userId: Number(last(x.user)) || null })) } : r; },
    assign: (gid, membership, role, on) => call('POST', `${g(gid)}/memberships/${encodeURIComponent(last(membership))}:${on ? 'assignRole' : 'unassignRole'}`, { role: `groups/${id(gid)}/roles/${id(role)}` }),
    answer: (gid, requestId, accept) => call('POST', `${g(gid)}/join-requests/${encodeURIComponent(last(requestId))}:${accept ? 'accept' : 'decline'}`, {}),
    async createExperience({ templatePlaceId, groupId, publish, name }) {
      const r = await call('POST', `/universes/v1/universes/create${groupId ? `?groupId=${id(groupId)}` : ''}`, { templatePlaceId: id(templatePlaceId), isPublish: Boolean(publish) });
      if (!r.ok) return r;
      const out = { ok: true, universeId: r.data?.universeId ?? null, rootPlaceId: r.data?.rootPlaceId ?? null };
      const title = String(name ?? '').trim().slice(0, 50);
      if (title) { // the create call cannot name it; the name lives on the root place
        const n = out.universeId && out.rootPlaceId ? await call('PATCH', `/cloud/v2/universes/${id(out.universeId)}/places/${id(out.rootPlaceId)}?updateMask=displayName`, { displayName: title }) : { ok: false, error: 'Roblox did not return the new ids.' };
        if (!n.ok) out.renameError = n.error;
      }
      return out;
    },
  };
}

// Public usernames for display; no key involved.
async function usernames(ids, fetchImpl = globalThis.fetch) {
  const list = [...new Set(ids.filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 100); const out = new Map();
  if (!list.length) return out;
  try {
    const res = await fetchImpl('https://users.roblox.com/v1/users', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ userIds: list, excludeBannedUsers: false }), credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (res.ok) for (const u of (await res.json()).data || []) if (Number.isSafeInteger(u.id)) out.set(u.id, String(u.name || '').slice(0, 60));
  } catch { /* names are a nicety */ }
  return out;
}

module.exports = { createApi, usernames };
