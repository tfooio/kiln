// Cloudflare Worker relay for Kiln teams. Stores each member's allowlisted agent status for 5 minutes; no files, prompts or paths.
import { sanitize } from '../src/team/status.js';

const CODE_TTL = 600; const STATUS_TTL = 300; const MAX_MEMBERS = 20; const MAX_BODY = 20000;
const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (t) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), (b) => b.toString(16).padStart(2, '0')).join('');
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ALPHABET[b % ALPHABET.length]).join('');
const bearer = (req) => (req.headers.get('authorization') || '').replace(/^Bearer /, '');
const reply = (o, status = 200) => Response.json(o, { status });

async function isOwner(req, env) { const t = bearer(req); return Boolean(env.OWNER_TOKEN) && Boolean(t) && (await sha(t)) === (await sha(env.OWNER_TOKEN)); }
async function memberOf(req, env) {
  const [id, secret] = bearer(req).split('.'); if (!/^[0-9a-f]{12}$/.test(id || '') || !secret) return null;
  const rec = await env.TEAM.get(`m:${id}`, 'json'); return rec && rec.hash === (await sha(secret)) ? { id, ...rec } : null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url); const route = `${req.method} ${url.pathname}`;
    if (route === 'POST /invite') { if (!(await isOwner(req, env))) return reply({ error: 'unauthorized' }, 401); const c = code(); await env.TEAM.put(`i:${c}`, '1', { expirationTtl: CODE_TTL }); return reply({ code: c, expiresInSeconds: CODE_TTL }); }
    if (route === 'POST /join') {
      let b; try { b = await req.json(); } catch { return reply({ error: 'bad request' }, 400); }
      const c = String(b?.code ?? '').toUpperCase(); const key = `i:${c}`;
      if (!/^[A-Z0-9]{10}$/.test(c) || !(await env.TEAM.get(key))) return reply({ error: 'invalid or expired code' }, 403);
      if ((await env.TEAM.list({ prefix: 'm:' })).keys.length >= MAX_MEMBERS) return reply({ error: 'team is full' }, 409);
      await env.TEAM.delete(key); // single use
      const id = hex(6); const secret = hex(16);
      await env.TEAM.put(`m:${id}`, JSON.stringify({ name: String(b?.name ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 30) || 'Teammate', hash: await sha(secret), joined: Date.now() }));
      return reply({ token: `${id}.${secret}`, memberId: id });
    }
    if (route === 'DELETE /member') { if (!(await isOwner(req, env))) return reply({ error: 'unauthorized' }, 401); const id = url.searchParams.get('id') || ''; if (!/^[0-9a-f]{12}$/.test(id)) return reply({ error: 'bad id' }, 400); await env.TEAM.delete(`m:${id}`); await env.TEAM.delete(`st:${id}`); return reply({ ok: true }); }
    const me = await memberOf(req, env); if (!me) return reply({ error: 'unauthorized' }, 401);
    if (route === 'DELETE /me') { await env.TEAM.delete(`m:${me.id}`); await env.TEAM.delete(`st:${me.id}`); return reply({ ok: true }); }
    if (route === 'POST /status') {
      const text = await req.text(); if (text.length > MAX_BODY) return reply({ error: 'too large' }, 413);
      let b; try { b = JSON.parse(text); } catch { return reply({ error: 'bad request' }, 400); }
      await env.TEAM.put(`st:${me.id}`, JSON.stringify({ ...sanitize(b), ts: Date.now() }), { expirationTtl: STATUS_TTL }); return reply({ ok: true });
    }
    if (route === 'GET /team') {
      const keys = (await env.TEAM.list({ prefix: 'm:' })).keys.map((k) => k.name.slice(2));
      const members = await Promise.all(keys.map(async (id) => { const m = await env.TEAM.get(`m:${id}`, 'json'); const st = await env.TEAM.get(`st:${id}`, 'json'); return m && { id, name: m.name, self: id === me.id, online: Boolean(st), agents: st?.agents || [], updated: st?.ts || null }; }));
      return reply({ members: members.filter(Boolean) });
    }
    return reply({ error: 'not found' }, 404);
  },
};
