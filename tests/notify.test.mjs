import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { tmp } from './helpers/transcripts.mjs';

const require = createRequire(import.meta.url);
const { createKeystore } = require('../src/roblox/keystore.js');
const { createNotifier } = require('../src/notify/discord.js');
const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() };
const HOOK = 'https://discord.com/api/webhooks/123456789012345678/' + 'a'.repeat(40);

function rig(status = 200) { const dir = tmp(); const calls = []; let t = 1000;
  const n = createNotifier({ dir, keystore: createKeystore({ file: path.join(dir, 'w.bin'), safeStorage: safe }), now: () => t, fetchImpl: async (u, o) => { calls.push({ u, o }); return { ok: status < 400, status }; } });
  return { n, calls, tick: (ms) => { t += ms; } }; }

test('notify: off by default and cannot be enabled without a webhook; rejects non-webhook URLs', async () => {
  const { n, calls } = rig(); assert.equal(n.view().enabled, false); n.setEnabled(true); assert.equal(n.view().enabled, false);
  for (const bad of ['', 'http://discord.com/api/webhooks/1/x', 'https://evil.example/api/webhooks/123456789/' + 'a'.repeat(30), 'https://discord.com/api/webhooks/abc/' + 'a'.repeat(30)]) assert.equal(n.setUrl(bad).ok, false);
  n.send('x'); assert.equal(calls.length, 0);
});

test('notify: sends only when enabled, with no mentions, trimmed text, no cookies; at most one per 5 seconds', async () => {
  const { n, calls, tick } = rig(); assert.equal(n.setUrl(HOOK).ok, true); n.setEnabled(true); assert.equal(n.view().enabled, true);
  n.send('Task finished @everyone ' + 'x'.repeat(900)); await new Promise((r) => setImmediate(r));
  const body = JSON.parse(calls[0].o.body); assert.deepEqual(body.allowed_mentions, { parse: [] }); assert.ok(body.content.length <= 500); assert.equal(calls[0].o.credentials, 'omit'); assert.equal(calls[0].u, HOOK);
  n.send('burst'); await new Promise((r) => setImmediate(r)); assert.equal(calls.length, 1);
  tick(6000); n.send('later'); await new Promise((r) => setImmediate(r)); assert.equal(calls.length, 2);
  assert.ok(!JSON.stringify(n.view()).includes('webhooks'));
});

test('notify: test reports plain errors; clear removes the URL and turns it off', async () => {
  const gone = rig(404); gone.n.setUrl(HOOK); assert.match((await gone.n.test()).error, /no longer exists/);
  const ok = rig(); ok.n.setUrl(HOOK); assert.equal((await ok.n.test()).ok, true);
  ok.n.setEnabled(true); ok.n.clear(); assert.deepEqual([ok.n.view().hasUrl, ok.n.view().enabled], [false, false]);
  assert.equal((await ok.n.test()).ok, false);
});

test('notify: accepts the webhook shapes people really paste and stores the canonical URL', async () => {
  const { normalizeWebhook } = require('../src/notify/discord.js'); const T = 'a'.repeat(40);
  for (const v of [`https://discord.com/api/webhooks/123456789012345678/${T}`, `  "https://discord.com/api/webhooks/123456789012345678/${T}"\n`, `https://ptb.discord.com/api/webhooks/123456789012345678/${T}/`, `https://canary.discord.com/api/v10/webhooks/123456789012345678/${T}?wait=true`, `https://discordapp.com/api/webhooks/123456789012345678/${T}`]) assert.equal(normalizeWebhook(v), `https://discord.com/api/webhooks/123456789012345678/${T}`, v);
  for (const v of ['', 'discord.com/api/webhooks/1/2', `https://evil.com/api/webhooks/123456789012345678/${T}`, `https://discord.com.evil.com/api/webhooks/123456789012345678/${T}`, `https://discord.com/api/webhooks/123456789012345678/short`, null]) assert.equal(normalizeWebhook(v), null, String(v));
});
