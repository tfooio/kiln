import { h } from '../lib/dom.js';
import { flash } from '../lib/toast.js';
import { confirmDialog } from '../lib/dialog.js';

let data = null; let loading = false; let busy = false; let msg = ''; let err = ''; let invite = '';
const refresh = () => window.dispatchEvent(new Event('kiln:refresh'));
const wb = () => window.workbench;

async function load(done) { if (loading) return; loading = true; try { data = await wb().teamGet(); } finally { loading = false; } done(); }
async function act(fn, ok = '') { busy = true; msg = ''; err = ''; flash('idle', 'Working...'); refresh(); let r; try { r = await fn(); } catch { r = { ok: false, error: 'Something went wrong. Try again.' }; } busy = false; if (r.ok) { msg = ok; flash('good', ok || 'Done.'); } else { err = r.error || 'That did not work.'; flash('error', err); } data = null; refresh(); return r; }
const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : `${m} min ago`; };

function summary(project) {
  const t = project.team;
  return [{ key: 'team', label: 'Team', home: false, num: t?.online ?? 0, fmt: (n) => (t?.joined ? `${n} online` : 'Not joined'), series: [], note: t?.joined ? `${t.members} members` : 'Share agent status with friends (off until you join)', help: 'See your teammates\' agents and whether they are online. Only agent name, area, state and model are shared, and only when you turn sharing on.' }];
}

function setup(d) {
  const name = h('input', { class: 'rename name-in', type: 'text', maxlength: '30', value: d.name, placeholder: 'Your name', 'aria-label': 'Your name' });
  const code = h('input', { class: 'rename tr-in', type: 'text', placeholder: 'Paste the team code your friend sent', 'aria-label': 'Team code', autocomplete: 'off' });
  const url = h('input', { class: 'rename tr-in', type: 'text', value: d.url, placeholder: 'https://kiln-team-relay.<you>.workers.dev', 'aria-label': 'Relay address' });
  const owner = h('input', { class: 'rename tr-in', type: 'password', placeholder: d.isOwner ? 'Owner token saved (type to replace)' : 'Owner token', autocomplete: 'off', 'aria-label': 'Owner token' });
  return h('div', {}, h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Join a team'),
    h('p', { class: 'dim' }, 'Ask the person who runs the team for a team code. Paste it here, type your name, press Join.'),
    h('div', { class: 'set-actions' }, code), h('div', { class: 'set-actions' }, name,
      h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: () => act(async () => { await wb().teamSet({ name: name.value }); return wb().teamJoin(code.value); }, 'You joined the team.') }, 'Join')),
    msg && h('p', { class: 'set-status', 'data-status': 'good' }, msg), err && h('p', { class: 'set-status', 'data-status': 'error' }, err)),
  h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Start a team (invite friends)'),
    h('p', { class: 'dim' }, 'Set up once: paste the relay address and owner token, then press the button. It checks them with the relay and copies a team code for your first friend.'),
    h('div', { class: 'set-actions' }, url), h('div', { class: 'set-actions' }, owner),
    h('p', { class: 'set-status', 'data-status': d.isOwner ? 'good' : 'idle' }, d.isOwner ? 'Owner token saved on this PC.' : 'No owner token saved yet.'),
    h('div', { class: 'set-actions' }, h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: () => act(async () => { if (url.value.trim()) { const c = await wb().teamSet({ url: url.value.trim() }); if (!c.ok) return c; } else if (!d.url) return { ok: false, error: 'Paste the relay address first (the https://...workers.dev link).' }; if (owner.value) { const k = await wb().teamOwnerToken(owner.value); if (!k.ok) return k; } return wb().teamInvite(); }, 'It works. Team code copied. Send it to your friend.') }, d.isOwner ? 'Make a team code for a friend' : 'Save and make a team code'))));
}

function members(d) {
  return h('div', {}, h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Sharing'),
    h('label', { class: 'dim' }, h('input', { type: 'checkbox', checked: d.sharing, onchange: (e) => act(() => wb().teamSharing(e.target.checked)) }), ' Share my agents\' status with the team'),
    h('p', { class: 'dim' }, 'Shared: agent name, area, working/idle/done, and model. Never shared: prompts, tasks, files, paths, tokens or usage.'),
    h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: async () => { if (await confirmDialog({ title: 'Leave the team?', yes: 'Leave', body: [h('p', {}, 'Your status is removed from the relay and you will need a new invite code to rejoin.')] })) act(() => wb().teamLeave()); } }, 'Leave team'),
      d.isOwner && h('button', { class: 'btn', type: 'button', disabled: busy, onclick: async () => { const r = await wb().teamInvite(); invite = r.ok ? 'x' : ''; err = r.ok ? '' : r.error; if (r.ok) flash('good', 'Team code copied. Send it to your friend.'); refresh(); } }, 'Invite a friend'),
      invite && h('span', { class: 'dim' }, 'Copied. Valid 10 minutes, one friend.'), err && h('span', { class: 'set-status', 'data-status': 'error' }, err))),
    ...d.members.map((m) => h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, `${m.name}${m.self ? ' (you)' : ''} · ${m.online ? 'sharing' : 'not sharing'}${m.updated ? ` · ${ago(m.updated)}` : ''}`),
      m.agents.length ? m.agents.map((a) => h('div', { class: 'tr-game' }, h('span', {}, a.name, h('span', { class: 'dim' }, a.area ? ` · ${a.area}` : '')), h('span', { class: 'mono dim' }, a.model || ''), h('span', { class: 'task-state ' + (a.status === 'working' ? 'running' : 'done') }, a.status))) : h('p', { class: 'dim' }, 'No agents shared.'),
      d.isOwner && !m.self && h('div', { class: 'set-actions' }, h('button', { class: 'btn', type: 'button', onclick: async () => { if (await confirmDialog({ title: `Remove ${m.name}?`, yes: 'Remove', body: [h('p', {}, `${m.name} loses access to the team immediately.`)] })) act(() => wb().teamRemove(m.id)); } }, 'Remove')))));
}

let nview = null; let nmsg = null; // { text, ok }
async function nload(done) { nview = await wb().notifyGet(); done(); }
async function saveHook(hook, note) {
  const say = (tone, text) => { note.hidden = false; note.dataset.status = tone; note.textContent = text; };
  if (!hook.value.trim()) return say('idle', 'Paste a webhook URL first.');
  say('idle', 'Saving...');
  try {
    const r = await wb().notifySetUrl(hook.value);
    if (!r.ok) return say('error', r.error || 'Could not save.');
    say('good', 'Saved. Press Send test to check it.'); nmsg = { text: 'Saved. Press Send test to check it.', ok: true }; nview = null; setTimeout(refresh, 1500);
  } catch { say('error', 'Something went wrong. Nothing was saved; try again.'); }
}
function notifyCard() {
  const note = h('span', { class: 'set-status', 'data-status': 'idle', hidden: true });
  const hook = h('input', { class: 'rename tr-in', type: 'password', placeholder: nview.hasUrl ? 'Webhook saved (paste to replace)' : 'https://discord.com/api/webhooks/...', autocomplete: 'off', 'aria-label': 'Discord webhook URL' });
  const run = async (fn, ok) => { let r; try { r = await fn(); } catch { r = { ok: false, error: 'Something went wrong. Try again.' }; } nmsg = r.ok ? (ok ? { text: ok, ok: true } : null) : { text: r.error || 'That did not work.', ok: false }; flash(r.ok ? 'good' : 'error', r.ok ? (ok || 'Done.') : (r.error || 'That did not work.')); nview = null; refresh(); };
  return h('div', { class: 'panel set' }, h('h3', { class: 'set-title' }, 'Discord notifications (optional)'),
    h('p', { class: 'dim' }, 'One short line in a Discord channel when a task you sent finishes, fails or needs input. In Discord: channel settings > Integrations > Webhooks > New Webhook > Copy URL. Stored encrypted; no task text, ever.'),
    h('div', { class: 'set-actions' }, hook, h('button', { class: 'btn', type: 'button', onclick: () => saveHook(hook, note) }, 'Save'), note),
    h('div', { class: 'set-actions' }, h('label', { class: 'dim' }, h('input', { type: 'checkbox', checked: nview.enabled, disabled: !nview.hasUrl, onchange: (e) => run(() => wb().notifyEnable(e.target.checked), '') }), ' Send notifications'),
      h('button', { class: 'btn', type: 'button', disabled: !nview.hasUrl, onclick: () => run(() => wb().notifyTest(), 'Test message sent.') }, 'Send test'),
      nview.hasUrl && h('button', { class: 'btn', type: 'button', onclick: () => run(() => wb().notifyClear(), 'Removed.') }, 'Remove'), nmsg && h('span', { class: 'set-status', 'data-status': nmsg.ok ? 'good' : 'error' }, nmsg.text)));
}

function detail() {
  const root = h('div', {});
  const paint = () => {
    if (!data) { root.replaceChildren(h('p', { class: 'dim' }, 'Loading…')); load(paint); return; }
    if (!nview) { nload(paint); }
    root.replaceChildren(...[...(data.joined ? [members(data)] : [setup(data)]), nview ? notifyCard() : null, data.joined && data.error ? h('p', { class: 'set-status', 'data-status': 'error' }, data.error) : null].filter(Boolean));
  };
  paint(); if (data) load(paint);
  return root;
}

export default { id: 'team', nav: 'Team', tag: 'claude', icon: 'agents', title: 'Claude · Team', blurb: 'See your teammates\' agents and who is online. Off until you join and turn sharing on.', empty: '', source: 'team', file: '', summary, detail };
