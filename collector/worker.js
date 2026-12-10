// Cloudflare Worker: collects Roblox chart snapshots every 30 minutes into KV and serves them to Kiln. Reuses Kiln's own reader and collector.
import { createReader } from '../src/trends/fetch.js';
import { createCollector } from '../src/trends/collect.js';

const TTL = 30 * 86400; const PAGE = 20;

const kvHistory = (kv) => ({ append: (s) => kv.put(`s:${String(s.ts).padStart(13, '0')}`, JSON.stringify(s), { expirationTtl: TTL }), prune() {} });

export default {
  async scheduled(_event, env) {
    const phrases = String(env.PHRASES || 'throw,pixel,2d,obby').split(',').map((p) => p.trim()).filter(Boolean).slice(0, 8);
    await createCollector({ reader: createReader(), history: kvHistory(env.SNAPSHOTS), getPhrases: () => phrases, gap: 0 }).refresh(true);
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!env.TOKEN || req.headers.get('authorization') !== `Bearer ${env.TOKEN}`) return new Response('unauthorized', { status: 401 });
    if (url.pathname !== '/snapshots') return new Response('not found', { status: 404 });
    const since = Number(url.searchParams.get('since')) || 0;
    const list = await env.SNAPSHOTS.list({ prefix: 's:', limit: 1000 });
    const names = list.keys.map((k) => k.name).filter((n) => Number(n.slice(2)) > since).slice(0, PAGE);
    const snapshots = (await Promise.all(names.map((n) => env.SNAPSHOTS.get(n, 'json')))).filter(Boolean);
    return Response.json({ snapshots, more: names.length === PAGE });
  },
};
