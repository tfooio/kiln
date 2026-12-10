// Optional Discord channel notifications through a webhook the user creates. The webhook URL is a secret: stored encrypted, never sent to the page.
// Messages carry only short status text (never prompts, paths or file names) and never mention anyone.
const fs = require('node:fs');
const path = require('node:path');

const URL_OK = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d{5,25}\/[\w-]{20,200}$/;
// Accepts what people actually paste (quotes, spaces, ptb./canary., /api/v10, trailing slash or query) and returns the canonical URL, or null.
function normalizeWebhook(input) {
  try {
    const u = new URL(String(input ?? '').trim().replace(/^["'<]+|["'>]+$/g, ''));
    if (u.protocol !== 'https:' || !/^(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/api(?:\/v\d+)?\/webhooks\/(\d{5,25})\/([\w-]{20,200})\/?$/);
    return m ? `https://discord.com/api/webhooks/${m[1]}/${m[2]}` : null;
  } catch { return null; }
}

function createNotifier({ dir, keystore, fetchImpl = globalThis.fetch, now = Date.now }) {
  const file = path.join(dir, 'notify.json');
  let cur; try { cur = { enabled: JSON.parse(fs.readFileSync(file, 'utf8')).enabled === true }; } catch { cur = { enabled: false }; }
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(cur)); };
  let last = -Infinity;
  async function post(text) {
    const url = keystore.get(); if (!url || !URL_OK.test(url)) return { ok: false, error: 'No valid webhook saved.' };
    try {
      const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'Kiln', content: String(text).slice(0, 500), allowed_mentions: { parse: [] } }), credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000) });
      return res.ok ? { ok: true } : { ok: false, error: res.status === 404 ? 'Discord says that webhook no longer exists.' : `Discord answered ${res.status}.` };
    } catch { return { ok: false, error: 'Could not reach Discord.' }; }
  }
  return {
    view: () => ({ enabled: cur.enabled, hasUrl: keystore.has(), available: keystore.available() }),
    setUrl(u) { const s = normalizeWebhook(u); if (!s) return { ok: false, error: 'That is not a Discord webhook URL. It should look like https://discord.com/api/webhooks/123.../abc...' }; return keystore.set(s); },
    clear() { keystore.clear(); cur.enabled = false; save(); return { ok: true }; },
    setEnabled(on) { cur.enabled = Boolean(on) && keystore.has(); save(); return { ok: true }; },
    test: () => post('Kiln is connected to this channel.'),
    // Fire and forget; at most one message per 5 seconds so a burst cannot flood the channel.
    send(text) { if (!cur.enabled) return; const t = now(); if (t - last < 5000) return; last = t; post(text).catch(() => {}); },
  };
}

module.exports = { createNotifier, URL_OK, normalizeWebhook };
